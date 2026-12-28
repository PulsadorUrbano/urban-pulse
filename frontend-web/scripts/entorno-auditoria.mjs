import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as pausa } from 'node:timers/promises';

// Reutiliza módulos reales. No implementa endpoints ni simula el transporte de auditoría.
const web = fileURLToPath(new URL('../', import.meta.url));
const backend = fileURLToPath(new URL('../../backend/', import.meta.url));
const audit = fileURLToPath(new URL('../../audit-service/', import.meta.url));
const requerirBackend = createRequire(join(backend, 'package.json'));
const requerirAudit = createRequire(join(audit, 'package.json'));
const proyecto = `urbanpulse-web-audit-${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const usuarioDb = 'web_audit_check';
const claveDb = randomBytes(24).toString('hex');
const tokenInterno = randomBytes(32).toString('base64url');
const claveCursor = randomBytes(32);
const secretoJwt = randomBytes(32).toString('hex');
const clavePrueba = 'UrbanPulse.pruebas.273';
const cuentas = new Map();
let composeBase, principal, persistencia, appBackend, appAudit, vite, terminal;
let arrancado = false, cerrando = false, puertoBackend, urlAudit, urlBackend;
let ClaseAudit, fabricaAudit, NestFactory, ModuloBackend, config;

function ejecutar(programa, argumentos, cwd = web, capturar = false) {
  return new Promise((resolve, reject) => {
    const hijo = spawn(programa, argumentos, { cwd, windowsHide: true,
      stdio: ['ignore', capturar ? 'pipe' : 'inherit', 'inherit'] });
    let salida = '';
    hijo.stdout?.setEncoding('utf8').on('data', (dato) => { salida += dato; });
    hijo.once('error', reject);
    hijo.once('close', (codigo) => codigo === 0 ? resolve(salida) : reject(new Error('Comando de preparación fallido.')));
  });
}
const compose = (args, capturar = false) => ejecutar('docker', [...composeBase, ...args], web, capturar);
const importar = (carpeta, ruta) => import(pathToFileURL(join(carpeta, ruta)).href);
async function urlBase(servicio) {
  const salida = await compose(['port', servicio, '5432'], true);
  const puerto = salida.trim().match(/^127\.0\.0\.1:(\d+)$/)?.[1];
  assert.ok(puerto, 'Puerto dinámico de base no reconocido');
  return `postgresql://${usuarioDb}:${claveDb}@127.0.0.1:${puerto}/${usuarioDb}`;
}
async function esperarSql(cliente) {
  for (let intento = 0; intento < 40; intento++) {
    try { await cliente.$queryRaw`SELECT 1`; return; } catch { await pausa(500); }
  }
  throw new Error('La base aislada no acepta conexiones desde el host.');
}
async function iniciarAudit(urlDb) {
  appAudit = await fabricaAudit.create(ClaseAudit.configurar(urlDb, { habilitado: false, url: '' },
    { habilitado: true, token: tokenInterno, claveCursor }), { logger: false, abortOnError: false });
  await appAudit.listen(0, '127.0.0.1'); urlAudit = await appAudit.getUrl();
  if (appBackend) {
    const { ClienteAuditoriaService } = await importar(backend, 'dist/consultas-auditoria/cliente-auditoria.service.js');
    appBackend.get(ClienteAuditoriaService).configuracion.url = urlAudit;
  }
}
async function iniciarBackend(duracion = '1h') {
  if (appBackend) await appBackend.close();
  config.AUDIT_SERVICE_URL = urlAudit; config.JWT_EXPIRES_IN = duracion;
  appBackend = await NestFactory.create(ModuloBackend, { logger: false, abortOnError: false });
  await appBackend.listen(puertoBackend ?? 0, '127.0.0.1');
  urlBackend = await appBackend.getUrl(); puertoBackend = Number(new URL(urlBackend).port);
}
async function respuesta(ruta, { token, estado = 200, body } = {}) {
  const r = await fetch(urlBackend + ruta, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(6000),
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal(r.status, estado, `Estado HTTP inesperado en ${ruta.split('?')[0]}`);
  if (ruta.startsWith('/audit/')) assert.equal(r.headers.get('cache-control'), 'no-store');
  return r.json();
}
const login = async (rol) => (await respuesta('/auth/login', {
  body: { usernameOrEmail: cuentas.get(rol).username, password: clavePrueba },
})).accessToken;
function evento(indice, incidencia, ahora) {
  const acciones = ['incident.created', 'incident.status_changed', 'incident.priority_changed',
    'incident.assignment_changed', 'incident.images_added'];
  const action = acciones[indice % 5];
  const cambios = {
    'incident.created': Object.fromEntries(Object.entries({ status: 'reported', priority: 'low', categoryId: null,
      urbanAssetId: null, departmentId: null, teamId: null, technicianId: null })
      .map(([campo, after]) => [campo, { before: null, after }])),
    'incident.status_changed': { status: { before: 'reported', after: 'validated' } },
    'incident.priority_changed': { priority: { before: 'high', after: 'high' } },
    'incident.assignment_changed': { departmentId: { before: null, after: randomUUID() },
      teamId: { before: null, after: randomUUID() }, technicianId: { before: null, after: null } },
    'incident.images_added': { imageIds: { before: [], after: [randomUUID()] } },
  };
  const ciudadano = action === 'incident.created' || action === 'incident.images_added';
  return { schemaVersion: 1, eventId: randomUUID(), incidentId: incidencia, incidentVersion: indice + 1, action,
    actor: action === 'incident.priority_changed' ? { type: 'service', id: 'backend.priority' }
      : { type: 'user', id: cuentas.get(ciudadano ? 'civic' : 'admin').id, role: ciudadano ? 'civic' : 'admin' },
    occurredAt: new Date(ahora - indice * 3600000).toISOString(), correlationId: randomUUID(),
    reason: ciudadano ? null : { text: indice === 1 ? 'x'.repeat(1000) : 'Prueba UI: <b>texto literal</b>', truncated: indice === 1 },
    changes: cambios[action] };
}
async function cerrar() {
  if (cerrando) return; cerrando = true; terminal?.close();
  for (const objeto of [vite, appBackend, appAudit]) { try { await objeto?.close(); } catch { /* Continuar limpieza. */ } }
  for (const cliente of [principal, persistencia]) { try { await cliente?.$disconnect(); } catch { /* Continuar limpieza. */ } }
  if (arrancado) {
    try { await compose(['down', '--remove-orphans']); }
    catch { console.error(`Limpieza pendiente del proyecto aislado ${proyecto}; no borres volúmenes.`); }
  }
  console.log('Entorno de prueba cerrado; volúmenes conservados.');
}
async function preparar() {
  await ejecutar('docker', ['info', '--format', '{{.ServerVersion}}'], web, true);
  const temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-web-audit-'));
  const archivoCompose = join(temporal, 'compose.json');
  const servicio = (image, volumen) => ({ image,
    environment: { POSTGRES_USER: usuarioDb, POSTGRES_PASSWORD: claveDb, POSTGRES_DB: usuarioDb },
    ports: ['127.0.0.1::5432'], volumes: [`${volumen}:/var/lib/postgresql/data`],
    healthcheck: { test: ['CMD-SHELL', `pg_isready -h 127.0.0.1 -U ${usuarioDb} -d ${usuarioDb}`],
      interval: '2s', timeout: '2s', retries: 45 } });
  await writeFile(archivoCompose, JSON.stringify({ services: {
    postgres: servicio('imresamu/postgis:16-3.5-bookworm', 'principal'),
    'audit-db': servicio('postgres:16-alpine', 'auditoria'),
  }, volumes: { principal: {}, auditoria: {} } }));
  const archivoEnv = join(temporal, 'vacio.env'); await writeFile(archivoEnv, '');
  composeBase = ['compose', '--file', archivoCompose, '--project-name', proyecto, '--env-file', archivoEnv];
  console.log(`Preparando proyecto aislado ${proyecto}. No usa bases habituales.`);
  arrancado = true; await compose(['up', '-d', '--wait', '--wait-timeout', '180']);
  const urlPrincipal = await urlBase('postgres'); const urlAuditoria = await urlBase('audit-db');
  for (const [carpeta, url, nombre] of [[backend, urlPrincipal, 'backend'], [audit, urlAuditoria, 'audit']]) {
    const configuracion = join(temporal, `prisma-${nombre}.mjs`);
    await writeFile(configuracion, `export default ${JSON.stringify({ schema: join(carpeta, 'prisma/schema.prisma'),
      migrations: { path: join(carpeta, 'prisma/migrations') }, datasource: { url } })};`);
    for (const args of [['migrate', 'deploy'], ['generate']]) {
      await ejecutar(process.execPath, [join(carpeta, 'node_modules/prisma/build/index.js'), ...args, '--config', configuracion], carpeta);
    }
    await ejecutar(process.execPath, [join(carpeta, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'], carpeta);
  }
  console.log('Migraciones y compilaciones completas. Cargando módulos reales.');
  requerirBackend('reflect-metadata');
  const { Module } = requerirBackend('@nestjs/common'); const { ConfigModule } = requerirBackend('@nestjs/config');
  ({ NestFactory } = requerirBackend('@nestjs/core'));
  const { PrismaPg } = requerirBackend('@prisma/adapter-pg'); const { hash } = requerirBackend('bcryptjs');
  const { PrismaClient } = await importar(backend, 'dist/generated/prisma/client.js');
  const { PrismaModule } = await importar(backend, 'dist/prisma/prisma.module.js');
  const { AuthModule } = await importar(backend, 'dist/auth/auth.module.js');
  const { ConsultasAuditoriaModule } = await importar(backend, 'dist/consultas-auditoria/consultas-auditoria.module.js');
  ({ AppModule: ClaseAudit } = await importar(audit, 'dist/app.module.js'));
  const { PrismaService } = await importar(audit, 'dist/persistencia/prisma.service.js');
  const { PersistirEventoService } = await importar(audit, 'dist/consumo/services/persistir-evento.service.js');
  const { validarEvento } = await importar(audit, 'dist/consumo/validacion/validar-evento.js');
  fabricaAudit = requerirAudit('@nestjs/core').NestFactory;
  principal = new PrismaClient({ adapter: new PrismaPg({ connectionString: urlPrincipal, max: 3, connectionTimeoutMillis: 1000 }) });
  persistencia = new PrismaService(urlAuditoria);
  await esperarSql(principal); await esperarSql(persistencia);
  console.log('Conexión SQL real con ambas bases correcta. Preparando cuentas y 32 eventos.');
  for (const role of ['admin', 'auditor', 'analyst', 'administrative', 'department', 'team', 'technician', 'civic']) {
    cuentas.set(role, await principal.user.create({ data: { id: randomUUID(), username: `audit_${role}`,
      email: `audit_${role}@example.test`, password: await hash(clavePrueba, 4), role, isActive: true } }));
  }
  const incidencia = randomUUID(); const ahora = Date.now(); const eventos = [];
  for (let i = 0; i < 32; i++) {
    const e = evento(i, incidencia, ahora); eventos.push(e);
    const validado = validarEvento(Buffer.from(JSON.stringify(e)), { deliveryMode: 2, contentType: 'application/json',
      contentEncoding: 'utf-8', messageId: e.eventId, correlationId: e.correlationId, type: e.action });
    assert.equal(await new PersistirEventoService(persistencia).procesar(validado), 'INSERTADO');
  }
  console.log('Datos de prueba guardados. Iniciando audit-service y backend reales.');
  await iniciarAudit(urlAuditoria);
  config = { DATABASE_URL: urlPrincipal, JWT_SECRET: secretoJwt, JWT_EXPIRES_IN: '1h', DB_SYNC: '', NODE_ENV: 'test',
    DEV_MODE: 'false', AUDIT_QUERY_ENABLED: 'true', AUDIT_INTERNAL_TOKEN: tokenInterno,
    AUDIT_SERVICE_URL: urlAudit, AUDIT_INTERNAL_ALLOW_HTTP: 'true' };
  process.env.NODE_ENV = 'test'; process.env.DEV_MODE = 'false';
  ModuloBackend = class EntornoWebAuditoria {};
  Module({ imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, ignoreEnvVars: true,
    load: [() => config] }), PrismaModule, AuthModule, ConsultasAuditoriaModule] })(ModuloBackend);
  await iniciarBackend();
  console.log('Servicios reales iniciados. Comprobando HTTP público con JWT.');
  for (const rol of cuentas.keys()) {
    const token = await login(rol);
    await respuesta('/audit/events', { token, estado: rol === 'admin' || rol === 'auditor' ? 200 : 403 });
  }
  const token = await login('auditor');
  const primera = await respuesta('/audit/events?limit=20', { token });
  assert.equal(primera.items.length, 20); assert.ok(primera.nextCursor);
  const segunda = await respuesta(`/audit/events?limit=20&cursor=${encodeURIComponent(primera.nextCursor)}`, { token });
  assert.equal(segunda.items.length, 12);
  assert.equal(new Set([...primera.items, ...segunda.items].map((e) => e.eventId)).size, 32);
  assert.equal((await respuesta(`/audit/events/${eventos[1].eventId}`, { token })).reason.truncated, true);
  const estadisticas = await respuesta('/audit/statistics', { token });
  assert.equal(estadisticas.total, 32); assert.equal(estadisticas.byAction.reduce((n, fila) => n + fila.count, 0), 32);
  await principal.user.update({ where: { id: cuentas.get('auditor').id }, data: { role: 'analyst' } });
  await respuesta('/audit/events', { token, estado: 403 });
  await principal.user.update({ where: { id: cuentas.get('auditor').id }, data: { role: 'auditor', isActive: false } });
  await respuesta('/audit/events', { token, estado: 401 });
  await principal.user.update({ where: { id: cuentas.get('auditor').id }, data: { isActive: true } });
  await appAudit.close(); appAudit = null; await respuesta('/audit/events', { token, estado: 503 });
  await iniciarAudit(await urlBase('audit-db')); await respuesta('/audit/events', { token });
  console.log('HTTP real correcto: ocho roles, cursor 20+12 sin repetidos, detalle, indicadores, rol/inactividad y caída/recuperación.');
  const { createServer } = await import(pathToFileURL(createRequire(join(web, 'package.json')).resolve('vite')).href);
  vite = await createServer({ root: web, envDir: false,
    define: { 'import.meta.env.VITE_BACKEND_URL': JSON.stringify('/api') }, server: { host: '127.0.0.1', port: 0,
    proxy: { '/api': { target: urlBackend, changeOrigin: true, rewrite: (ruta) => ruta.replace(/^\/api/, '') } } } });
  await vite.listen();
  console.log(`Interfaz real lista: http://127.0.0.1:${vite.httpServer.address().port}/?vista=auditoria`);
  console.log('Cuentas desechables: audit_admin, audit_auditor y audit_<rol>. Contraseña exclusiva de prueba: ' + clavePrueba);
  console.log('Incidencia de prueba para filtrar: ' + incidencia);
  console.log('Comandos: parar, recuperar, sin-permiso [admin|auditor], inactivo [admin|auditor], restaurar [admin|auditor], sesion-corta, sesion-normal, salir.');
  terminal = createInterface({ input: process.stdin, output: process.stdout });
  for await (const linea of terminal) {
    const [comando, rol = 'auditor'] = linea.trim().split(/\s+/);
    try {
      if (comando === 'salir') break;
      if (comando === 'parar') { await appAudit?.close(); appAudit = null; console.log('audit-service detenido. Actualiza la UI.'); }
      else if (comando === 'recuperar') {
        if (!appAudit) await iniciarAudit(await urlBase('audit-db'));
        console.log('audit-service recuperado; reintenta desde la UI.');
      } else if (['sin-permiso', 'inactivo', 'restaurar'].includes(comando) && ['admin', 'auditor'].includes(rol)) {
        await principal.user.update({ where: { id: cuentas.get(rol).id }, data: comando === 'sin-permiso' ? { role: 'analyst' }
          : comando === 'inactivo' ? { isActive: false } : { role: rol, isActive: true } });
        console.log(`Cuenta desechable ${rol} actualizada. Pulsa Actualizar con su sesión vigente.`);
      } else if (comando === 'sesion-corta' || comando === 'sesion-normal') {
        await iniciarBackend(comando === 'sesion-corta' ? '10s' : '1h');
        console.log('Nueva duración aplicada. Cierra sesión e inicia de nuevo; los tokens previos mantienen su expiración original.');
      } else console.log('Comando no reconocido; no se ha modificado el entorno.');
    } catch { console.error('Comando incompleto; comprueba el estado antes de continuar.'); }
  }
}
process.once('SIGINT', () => void cerrar());
process.once('SIGTERM', () => void cerrar());
try { await preparar(); }
catch (error) {
  const mensaje = error instanceof Error ? error.message : 'Error desconocido';
  const seguro = mensaje.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, '[conexión omitida]')
    .replaceAll(claveDb, '[omitido]').replaceAll(tokenInterno, '[omitido]').replaceAll(secretoJwt, '[omitido]');
  console.error('Verificación web incompleta: ' + seguro.slice(0, 1000));
  process.exitCode = 1;
}
finally { await cerrar(); }
