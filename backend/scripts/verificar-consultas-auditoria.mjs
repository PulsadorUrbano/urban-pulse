import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { cp, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer, request as peticionHttp } from 'node:http';
import { setTimeout as pausa } from 'node:timers/promises';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { hash } from 'bcryptjs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { PrismaModule } from '../dist/prisma/prisma.module.js';
import { AuthModule } from '../dist/auth/auth.module.js';
import { ConsultasAuditoriaModule } from '../dist/consultas-auditoria/consultas-auditoria.module.js';
import { configurarSwaggerDesarrollo } from '../dist/configuracion/swagger-desarrollo.js';
import { ClienteAuditoriaService } from '../dist/consultas-auditoria/cliente-auditoria.service.js';

const backend = fileURLToPath(new URL('../', import.meta.url));
const auditoria = fileURLToPath(
  new URL('../../audit-service/', import.meta.url),
);
const proyecto =
  'urbanpulse-consultas-' + randomUUID().replaceAll('-', '').slice(0, 12);
const base = 'consultas_' + randomUUID().replaceAll('-', '');
const tokenInterno = randomBytes(32).toString('base64url');
const claveCursor = randomBytes(32);
const aplicaciones = new Set();
const anteriorEntorno = {
  NODE_ENV: process.env.NODE_ENV,
  DEV_MODE: process.env.DEV_MODE,
};
let composeBase,
  principal,
  persistencia,
  aplicacionBackend,
  aplicacionAudit,
  urlBackend,
  urlAudit,
  urlPrincipal,
  urlAuditoria;
let ClaseAudit, PrismaAudit, Persistir, validarEvento, fabricaAudit;
const originales = new Map();
const servidoresControlados = new Set();

function ejecutar(
  programa,
  argumentos,
  { cwd = backend, entorno = process.env, entrada = '', capturar = false } = {},
) {
  return new Promise((resolve, reject) => {
    const hijo = spawn(programa, argumentos, {
      cwd,
      env: entorno,
      windowsHide: true,
      stdio: ['pipe', capturar ? 'pipe' : 'inherit', 'inherit'],
    });
    let salida = '';
    if (capturar)
      hijo.stdout.setEncoding('utf8').on('data', (dato) => {
        salida += dato;
      });
    hijo.once('error', reject);
    hijo.once('close', (codigo) =>
      codigo === 0
        ? resolve(salida)
        : reject(new Error(`${programa}: código ${codigo}`)),
    );
    hijo.stdin.on('error', () => undefined);
    hijo.stdin.end(entrada);
  });
}
const compose = (args, opciones) =>
  ejecutar('docker', [...composeBase, ...args], opciones);
async function puerto(servicio) {
  const salida = await compose(['port', servicio, '5432'], { capturar: true });
  const valor = salida.trim().match(/^127\.0\.0\.1:(\d+)$/)?.[1];
  assert.ok(valor, 'Puerto dinámico no reconocido');
  return valor;
}
async function actualizarPuertos() {
  urlPrincipal = `postgresql://consultas_check:consultas_check_password@127.0.0.1:${await puerto('postgres')}/${base}`;
  urlAuditoria = `postgresql://consultas_check:consultas_check_password@127.0.0.1:${await puerto('audit-db')}/${base}`;
}
async function esperarBasesDesdeHost(baseExistente = base) {
  console.log('Esperando conexión SQL desde el host a ambas bases publicadas.');
  await hasta(
    async () => {
      await actualizarPuertos();
      for (const origen of [urlPrincipal, urlAuditoria]) {
        const url = new URL(origen);
        url.pathname = '/' + baseExistente;
        const prueba = new PrismaClient({
          adapter: new PrismaPg({
            connectionString: url.toString(),
            max: 1,
            connectionTimeoutMillis: 1000,
            query_timeout: 1000,
            statement_timeout: 1000,
          }),
        });
        try {
          await prueba.$queryRaw`SELECT 1`;
        } finally {
          await prueba.$disconnect();
        }
      }
      return true;
    },
    'conexión SQL real desde host (no solo pg_isready interno)',
    60000,
  );
}
async function hasta(comprobar, texto, plazo = 15000) {
  const fin = Date.now() + plazo;
  while (Date.now() < fin) {
    try {
      if (await comprobar()) return;
    } catch {}
    await pausa(200);
  }
  throw new Error('Espera agotada: ' + texto);
}
async function cerrar(app) {
  if (app && aplicaciones.delete(app)) {
    await app.close();
  }
}
async function iniciarAudit(token = tokenInterno, habilitado = true) {
  await cerrar(aplicacionAudit);
  aplicacionAudit = await fabricaAudit.create(
    ClaseAudit.configure(
      urlAuditoria,
      { enabled: false, url: '' },
      { enabled: habilitado, token, cursorKey: claveCursor },
    ),
    { logger: false, abortOnError: false },
  );
  aplicaciones.add(aplicacionAudit);
  await aplicacionAudit.listen(0, '127.0.0.1');
  urlAudit = await aplicacionAudit.getUrl();
  if (aplicacionBackend)
    aplicacionBackend.get(ClienteAuditoriaService).configuracion.url = urlAudit;
}
async function iniciarBackend() {
  const config = {
    DATABASE_URL: urlPrincipal,
    JWT_SECRET: randomBytes(32).toString('base64url'),
    JWT_EXPIRES_IN: '1h',
    DB_SYNC: '',
    NODE_ENV: 'test',
    DEV_MODE: 'false',
    AUDIT_QUERY_ENABLED: 'true',
    AUDIT_INTERNAL_TOKEN: tokenInterno,
    AUDIT_SERVICE_URL: urlAudit,
    AUDIT_INTERNAL_ALLOW_HTTP: 'true',
  };
  class VerificacionModule {}
  Module({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        ignoreEnvVars: true,
        load: [() => config],
      }),
      PrismaModule,
      AuthModule,
      ConsultasAuditoriaModule,
    ],
  })(VerificacionModule);
  aplicacionBackend = await NestFactory.create(VerificacionModule, {
    logger: false,
    abortOnError: false,
  });
  aplicaciones.add(aplicacionBackend);
  await aplicacionBackend.listen(0, '127.0.0.1');
  urlBackend = await aplicacionBackend.getUrl();
  const documento = SwaggerModule.createDocument(
    aplicacionBackend,
    new DocumentBuilder().addBearerAuth().build(),
  );
  process.env.NODE_ENV = 'development';
  process.env.DEV_MODE = 'true';
  configurarSwaggerDesarrollo(documento);
  for (const ruta of [
    '/audit/events',
    '/audit/events/{eventId}',
    '/audit/statistics',
  ]) {
    const operacion = documento.paths[ruta].get;
    assert.deepEqual(operacion.security, [{ bearer: [] }]);
    for (const estado of ['200', '400', '401', '403', '503'])
      assert.ok(operacion.responses[estado]);
  }
  process.env.DEV_MODE = 'false';
  process.env.NODE_ENV = 'test';
}
async function respuesta(
  ruta,
  {
    token,
    estado = 200,
    interna = false,
    method = 'GET',
    body,
    headers = {},
  } = {},
) {
  const r = await fetch((interna ? urlAudit : urlBackend) + ruta, {
    method,
    signal: AbortSignal.timeout(6000),
    headers: {
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const texto = await r.text();
  assert.equal(
    r.status,
    estado,
    `HTTP ${ruta}: esperado ${estado}, recibido ${r.status}`,
  );
  const datos = JSON.parse(texto);
  if (ruta.startsWith('/audit/') || ruta.startsWith('/internal/audit/')) {
    if (!(interna && estado === 404 && datos.code === undefined))
      assert.equal(r.headers.get('cache-control'), 'no-store');
  }
  if (
    estado >= 400 &&
    ((!interna && ruta.startsWith('/audit/')) ||
      (interna && ruta.startsWith('/internal/audit/') && estado !== 404))
  ) {
    assert.deepEqual(Object.keys(datos).sort(), [
      'code',
      'correlationId',
      'message',
      'statusCode',
    ]);
    assert.equal(datos.statusCode, estado);
    assert.match(datos.correlationId, /^[0-9a-f-]{36}$/);
    assert.ok(
      !texto.includes(tokenInterno) &&
        !texto.includes('SELECT ') &&
        !texto.includes('postgresql:') &&
        !texto.includes('stack'),
    );
  }
  return datos;
}
async function crearUsuario(role, isActive = true) {
  const nombre = 'u_' + randomUUID().replaceAll('-', '');
  return principal.user.create({
    data: {
      id: randomUUID(),
      username: nombre,
      email: nombre + '@example.test',
      password: await hash('clave-pruebas-aisladas', 4),
      role,
      isActive,
    },
  });
}
async function login(usuario) {
  return (
    await respuesta('/auth/login', {
      method: 'POST',
      body: {
        usernameOrEmail: usuario.username,
        password: 'clave-pruebas-aisladas',
      },
    })
  ).accessToken;
}
async function cabeceraDuplicada(ruta) {
  return new Promise((resolve, reject) => {
    const url = new URL(ruta, urlAudit);
    // Al enviar cabeceras como array, Node no añade Host automáticamente.
    // Sin Host, HTTP/1.1 devuelve 400 antes de llegar al guard de auditoría.
    const peticion = peticionHttp(
      url,
      {
        headers: [
          'Host',
          url.host,
          'Authorization',
          'Bearer ' + tokenInterno,
          'authorization',
          'Bearer ' + tokenInterno,
        ],
      },
      (respuesta) => {
        respuesta.resume();
        respuesta.on('end', () => resolve(respuesta.statusCode));
      },
    );
    peticion.once('error', reject);
    peticion.setTimeout(5000, () =>
      peticion.destroy(new Error('Timeout de verificación')),
    );
    peticion.end();
  });
}
async function servidorControlado(manejador) {
  const servidor = createServer(manejador);
  servidoresControlados.add(servidor);
  await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
  return 'http://127.0.0.1:' + servidor.address().port;
}
function evento(
  action,
  occurredAt,
  incidentId = randomUUID(),
  incidentVersion = 1,
  eventId = randomUUID(),
) {
  const actor =
    action === 'incident.created' || action === 'incident.images_added'
      ? { type: 'user', id: randomUUID(), role: 'civic' }
      : { type: 'user', id: randomUUID(), role: 'admin' };
  const reason =
    action === 'incident.created' || action === 'incident.images_added'
      ? null
      : { text: 'Motivo reservado de prueba', truncated: false };
  let changes;
  if (action === 'incident.created')
    changes = Object.fromEntries(
      Object.entries({
        status: 'reported',
        priority: 'low',
        categoryId: null,
        urbanAssetId: null,
        departmentId: null,
        teamId: null,
        technicianId: null,
      }).map(([campo, after]) => [campo, { before: null, after }]),
    );
  if (action === 'incident.status_changed')
    changes = { status: { before: 'reported', after: 'validated' } };
  if (action === 'incident.priority_changed')
    changes = { priority: { before: 'low', after: 'high' } };
  if (action === 'incident.assignment_changed')
    changes = {
      departmentId: { before: null, after: randomUUID() },
      teamId: { before: null, after: randomUUID() },
      technicianId: { before: null, after: null },
    };
  if (action === 'incident.images_added')
    changes = { imageIds: { before: [], after: [randomUUID()] } };
  return {
    schemaVersion: 1,
    eventId,
    incidentId,
    incidentVersion,
    action,
    actor,
    occurredAt,
    correlationId: randomUUID(),
    reason,
    changes,
  };
}
async function guardar(e) {
  const validado = validarEvento(Buffer.from(JSON.stringify(e)), {
    deliveryMode: 2,
    contentType: 'application/json',
    contentEncoding: 'utf-8',
    messageId: e.eventId,
    correlationId: e.correlationId,
    type: e.action,
  });
  const resultado = await new Persistir(persistencia).process(validado);
  originales.set(e.eventId, structuredClone(e));
  return resultado;
}
function coherencia(datos) {
  assert.equal(
    datos.byAction.reduce((suma, fila) => suma + fila.count, 0),
    datos.total,
  );
  assert.equal(
    datos.series.reduce((suma, fila) => suma + fila.count, 0),
    datos.total,
  );
}

async function verificar() {
  await ejecutar('docker', ['info', '--format', '{{.ServerVersion}}'], {
    capturar: true,
  });
  const temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-consultas-'));
  const archivoEnv = join(temporal, 'compose.env');
  await writeFile(archivoEnv, '');
  composeBase = [
    'compose',
    '--file',
    join(backend, 'test/auditoria/consultas/compose.yml'),
    '--project-name',
    proyecto,
    '--env-file',
    archivoEnv,
  ];
  process.env.DEV_MODE = 'false';
  process.env.NODE_ENV = 'test';
  try {
    console.log(`Proyecto aislado ${proyecto}; bases nuevas ${base}.`);
    await compose(['config', '--quiet']);
    await compose(['up', '-d', '--wait', '--wait-timeout', '180']);
    await esperarBasesDesdeHost('consultas_check');
    for (const servicio of ['postgres', 'audit-db'])
      await compose([
        'exec',
        '-T',
        servicio,
        'psql',
        '-X',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        'consultas_check',
        '-d',
        'consultas_check',
        '-c',
        `CREATE DATABASE "${base}";`,
      ]);
    await actualizarPuertos();
    await esperarBasesDesdeHost();
    const migraciones = join(temporal, 'migraciones');
    await cp(join(backend, 'prisma/migrations'), migraciones, {
      recursive: true,
      filter: (fuente) => !fuente.endsWith('20261213000000_rol_auditor'),
    });
    const configBackend = join(temporal, 'prisma-backend.mjs');
    const configAudit = join(temporal, 'prisma-audit.mjs');
    await writeFile(
      configBackend,
      'export default ' +
        JSON.stringify({
          schema: join(backend, 'prisma/schema.prisma'),
          migrations: { path: migraciones },
          datasource: { url: urlPrincipal },
        }),
    );
    await writeFile(
      configAudit,
      'export default ' +
        JSON.stringify({
          schema: join(auditoria, 'prisma/schema.prisma'),
          migrations: { path: join(auditoria, 'prisma/migrations') },
          datasource: { url: urlAuditoria },
        }),
    );
    const migrar = (carpeta, config) =>
      ejecutar(
        process.execPath,
        [
          join(carpeta, 'node_modules/prisma/build/index.js'),
          'migrate',
          'deploy',
          '--config',
          config,
        ],
        { cwd: carpeta },
      );
    await migrar(backend, configBackend);
    principal = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: urlPrincipal,
        max: 3,
        connectionTimeoutMillis: 1000,
      }),
    });
    const previo = await crearUsuario('analyst');
    await cp(
      join(backend, 'prisma/migrations/20261213000000_rol_auditor'),
      join(migraciones, '20261213000000_rol_auditor'),
      { recursive: true },
    );
    await migrar(backend, configBackend);
    await migrar(backend, configBackend);
    assert.equal(
      (await principal.user.findUnique({ where: { id: previo.id } })).role,
      'analyst',
    );
    await migrar(auditoria, configAudit);
    await migrar(auditoria, configAudit);
    for (const args of [
      [
        join(auditoria, 'node_modules/prisma/build/index.js'),
        'generate',
        '--config',
        configAudit,
      ],
      [join(auditoria, 'node_modules/@nestjs/cli/bin/nest.js'), 'build'],
    ])
      await ejecutar(process.execPath, args, { cwd: auditoria });
    ({ AppModule: ClaseAudit } =
      await import('../../audit-service/dist/app.module.js'));
    ({ PrismaService: PrismaAudit } =
      await import('../../audit-service/dist/persistence/prisma.service.js'));
    ({ EventStoreService: Persistir } =
      await import('../../audit-service/dist/consumer/services/event-store.service.js'));
    ({ validateEvent: validarEvento } =
      await import('../../audit-service/dist/consumer/validation/validate-event.js'));
    fabricaAudit = createRequire(join(auditoria, 'package.json'))(
      '@nestjs/core',
    ).NestFactory;
    persistencia = new PrismaAudit(urlAuditoria);
    await iniciarAudit();
    await iniciarBackend();
    const admin = await crearUsuario('admin');
    const auditor = await crearUsuario('auditor');
    const civic = await crearUsuario('civic');
    const tokens = {
      admin: await login(admin),
      auditor: await login(auditor),
      civic: await login(civic),
      analyst: await login(previo),
    };
    assert.ok(tokens.auditor);
    assert.equal(
      (await respuesta('/auth/me', { token: tokens.auditor })).role,
      'auditor',
    );
    for (const role of ['auditor', 'admin', { role: 'auditor' }])
      await respuesta('/auth/register', {
        method: 'POST',
        estado: 400,
        body: {
          username: 'registro.prueba',
          email: 'registro@example.test',
          password: 'clave-prueba-registro',
          role,
        },
      });
    const altaPublica = await respuesta('/auth/register', {
      method: 'POST',
      estado: 201,
      body: {
        username: 'registro.prueba',
        email: 'registro@example.test',
        password: 'clave-prueba-registro',
      },
    });
    assert.equal(altaPublica.role, 'civic');
    console.log(
      'Correcto: migración aditiva/reaplicación, login auditor y registro sin escalada.',
    );

    const acciones = [
      'incident.created',
      'incident.status_changed',
      'incident.priority_changed',
      'incident.assignment_changed',
      'incident.images_added',
    ];
    const incidencia = randomUUID();
    for (let i = 0; i < 10; i++)
      await guardar(
        evento(
          acciones[i % 5],
          i < 2
            ? '2024-02-28T23:59:59.999Z'
            : i < 8
              ? '2024-02-29T12:00:00.000Z'
              : '2024-03-01T00:00:00.000Z',
          incidencia,
          i + 1,
        ),
      );
    const conocido = [...originales.values()][0];
    for (const modo of [false, true]) {
      process.env.NODE_ENV = modo ? 'development' : 'test';
      process.env.DEV_MODE = String(modo);
      for (const ruta of [
        '/audit/events',
        '/audit/events/' + conocido.eventId,
        '/audit/statistics?from=2024-02-28&to=2024-03-01',
      ]) {
        await respuesta(ruta, { estado: 401 });
        await respuesta(ruta, { token: 'invalido', estado: 401 });
        for (const role of ['civic', 'analyst'])
          await respuesta(ruta, { token: tokens[role], estado: 403 });
        for (const role of ['admin', 'auditor'])
          await respuesta(ruta, { token: tokens[role] });
      }
    }
    process.env.NODE_ENV = 'test';
    process.env.DEV_MODE = 'false';
    await principal.user.update({
      where: { id: admin.id },
      data: { role: 'civic' },
    });
    await respuesta('/audit/events', { token: tokens.admin, estado: 403 });
    await principal.user.update({
      where: { id: admin.id },
      data: { role: 'admin', isActive: false },
    });
    await respuesta('/audit/events', { token: tokens.admin, estado: 401 });
    await principal.user.update({
      where: { id: admin.id },
      data: { isActive: true },
    });
    await principal.user.update({
      where: { id: civic.id },
      data: { role: 'auditor' },
    });
    await respuesta('/audit/events', { token: tokens.civic });
    const borrado = await crearUsuario('auditor');
    const tokenBorrado = await login(borrado);
    await principal.user.delete({ where: { id: borrado.id } });
    await respuesta('/audit/events', { token: tokenBorrado, estado: 401 });
    console.log(
      'Correcto: permisos actuales, DEV_MODE, bajas, inexistente y tokens antiguos.',
    );

    for (const ruta of [
      '/internal/audit/events',
      '/internal/audit/events/' + conocido.eventId,
      '/internal/audit/statistics',
    ]) {
      await respuesta(ruta, { interna: true, estado: 401 });
      await respuesta(ruta, {
        interna: true,
        token: randomBytes(32).toString('base64url'),
        estado: 401,
      });
      await respuesta(ruta, { interna: true, token: tokenInterno });
      assert.equal(
        await cabeceraDuplicada(ruta),
        401,
        'El guard debe rechazar Authorization repetida en ' + ruta,
      );
    }
    await respuesta('/audit/events', { interna: true, estado: 404 });
    await respuesta('/health', { interna: true });
    await respuesta('/health/ready', { interna: true });
    const detalle = await respuesta('/audit/events/' + conocido.eventId, {
      token: tokens.auditor,
    });
    const { receivedAt, ...original } = detalle;
    assert.deepEqual(original, conocido);
    assert.ok(receivedAt);
    await respuesta('/audit/events/' + randomUUID(), {
      token: tokens.auditor,
      estado: 404,
    });
    await respuesta('/audit/events/no-valido', {
      token: tokens.auditor,
      estado: 400,
    });
    await respuesta('/audit/events/' + conocido.eventId + '?foo=1', {
      token: tokens.auditor,
      estado: 400,
    });
    assert.equal(
      (
        await respuesta('/audit/events?incidentId=' + randomUUID(), {
          token: tokens.auditor,
        })
      ).items.length,
      0,
    );
    for (const query of [
      'foo=1',
      'limit=1&limit=2',
      'actor[type]=user',
      'actorId=' + randomUUID(),
      'actorType=service&actorId=' + randomUUID(),
      'from=2023-02-29',
      'to=2024-04-31',
      'from=2024-03-01&to=2024-02-29',
      'limit=',
      'limit=101',
      'cursor=manipulado',
    ])
      await respuesta('/audit/events?' + query, {
        token: tokens.auditor,
        estado: 400,
      });
    const filtrado = await respuesta(
      '/audit/events?incidentId=' +
        incidencia.toUpperCase() +
        '&actorType=user&actorId=' +
        conocido.actor.id +
        '&action=' +
        conocido.action +
        '&from=2024-02-28&to=2024-02-28',
      { token: tokens.auditor },
    );
    assert.deepEqual(
      filtrado.items.map((e) => e.eventId),
      [conocido.eventId],
    );
    console.log(
      'Correcto: autenticación interna, salud, detalle y filtros estrictos.',
    );

    const primera = await respuesta(
      '/audit/events?limit=3&incidentId=' + incidencia,
      { token: tokens.auditor },
    );
    assert.equal(primera.items.length, 3);
    assert.ok(primera.nextCursor);
    assert.ok(
      !('changes' in primera.items[0]) && !('reason' in primera.items[0]),
    );
    await respuesta(
      '/audit/events?limit=3&actorType=user&cursor=' + primera.nextCursor,
      { token: tokens.auditor, estado: 400 },
    );
    const manipulado =
      primera.nextCursor.slice(0, 25) +
      (primera.nextCursor[25] === 'A' ? 'B' : 'A') +
      primera.nextCursor.slice(26);
    await respuesta(
      '/audit/events?incidentId=' + incidencia + '&cursor=' + manipulado,
      { token: tokens.auditor, estado: 400 },
    );
    const delante = evento(
      'incident.priority_changed',
      '2024-03-02T00:00:00.000Z',
      incidencia,
      11,
    );
    const detras = evento(
      'incident.priority_changed',
      '2024-02-27T00:00:00.000Z',
      incidencia,
      12,
    );
    await guardar(delante);
    await guardar(detras);
    const ids = primera.items.map((e) => e.eventId);
    let cursor = primera.nextCursor;
    while (cursor) {
      const pagina = await respuesta(
        '/audit/events?limit=2&incidentId=' +
          incidencia.toUpperCase() +
          '&cursor=' +
          cursor,
        { token: tokens.auditor },
      );
      ids.push(...pagina.items.map((e) => e.eventId));
      cursor = pagina.nextCursor;
    }
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length, 11);
    assert.ok(ids.includes(detras.eventId) && !ids.includes(delante.eventId));
    assert.equal(
      (
        await respuesta('/audit/events?incidentId=' + incidencia, {
          token: tokens.auditor,
        })
      ).items[0].eventId,
      delante.eventId,
    );
    const fechaOriginal = (
      await persistencia.eventoAuditoria.findUnique({
        where: { eventId: conocido.eventId },
      })
    ).receivedAt;
    assert.equal(await guardar(conocido), 'DUPLICADO');
    assert.equal(
      (
        await persistencia.eventoAuditoria.findUnique({
          where: { eventId: conocido.eventId },
        })
      ).receivedAt.toISOString(),
      fechaOriginal.toISOString(),
    );
    console.log(
      'Correcto: cursor ligado a filtros, empates, cambios de limit, tardíos y ausencia de duplicados.',
    );

    for (const granularity of ['day', 'week', 'month']) {
      const datos = await respuesta(
        '/audit/statistics?from=2024-02-28&to=2024-03-01&granularity=' +
          granularity,
        { token: tokens.auditor },
      );
      coherencia(datos);
      assert.equal(datos.total, 10);
      assert.equal(datos.byAction.length, 5);
      assert.equal(datos.coverageStartedAt, null);
      if (granularity === 'day')
        assert.deepEqual(
          datos.series.map((e) => e.count),
          [2, 6, 2],
        );
      if (granularity === 'week')
        assert.deepEqual(
          datos.series.map((e) => [e.start, e.end]),
          [['2024-02-28T00:00:00.000Z', '2024-03-02T00:00:00.000Z']],
        );
    }
    const solo = await respuesta(
      '/audit/statistics?from=2024-02-28&to=2024-03-01&action=incident.created',
      { token: tokens.auditor },
    );
    coherencia(solo);
    assert.equal(solo.total, 2);
    assert.equal(solo.byAction.filter((e) => e.count > 0).length, 1);
    const servicio = evento(
      'incident.priority_changed',
      '2026-12-30T23:59:59.999Z',
    );
    servicio.actor = { type: 'service', id: 'backend.priority' };
    await guardar(servicio);
    await guardar(
      evento('incident.priority_changed', '2027-01-04T00:00:00.000Z'),
    );
    const semanas = await respuesta(
      '/audit/statistics?from=2026-12-30&to=2027-01-05&granularity=week',
      { token: tokens.auditor },
    );
    coherencia(semanas);
    assert.deepEqual(
      semanas.series.map((e) => [e.start, e.end, e.count]),
      [
        ['2026-12-30T00:00:00.000Z', '2027-01-04T00:00:00.000Z', 1],
        ['2027-01-04T00:00:00.000Z', '2027-01-06T00:00:00.000Z', 1],
      ],
    );
    const porServicio = await respuesta(
      '/audit/statistics?from=2026-12-01&to=2026-12-31&actorType=service&actorId=backend.priority&incidentId=' +
        servicio.incidentId +
        '&action=incident.priority_changed',
      { token: tokens.auditor },
    );
    coherencia(porServicio);
    assert.equal(porServicio.total, 1);
    const vacio = await respuesta(
      '/audit/statistics?from=2024-01-01&to=2024-01-03',
      { token: tokens.auditor },
    );
    coherencia(vacio);
    assert.equal(vacio.total, 0);
    assert.equal(vacio.series.length, 3);
    const normal = await respuesta('/audit/statistics', {
      token: tokens.auditor,
    });
    assert.equal(
      (Date.parse(normal.to) - Date.parse(normal.from)) / 86400000 + 1,
      30,
    );
    await respuesta('/audit/statistics?from=2024-01-01&to=2024-12-31', {
      token: tokens.auditor,
    });
    for (const query of [
      'from=2024-01-01&to=2025-01-01',
      'from=2024-01-01',
      'to=2024-01-01',
      'limit=1',
      'cursor=x',
      'granularity=hour',
    ])
      await respuesta('/audit/statistics?' + query, {
        token: tokens.auditor,
        estado: 400,
      });
    const insertar = (async () => {
      for (let i = 0; i < 15; i++)
        await guardar(
          evento('incident.priority_changed', '2024-02-29T13:00:00.000Z'),
        );
    })();
    for (let i = 0; i < 8; i++)
      coherencia(
        await respuesta('/audit/statistics?from=2024-02-28&to=2024-03-01', {
          token: tokens.auditor,
        }),
      );
    await insertar;
    console.log(
      'Correcto: indicadores conocidos, UTC, ceros, rangos y sumas bajo inserción concurrente.',
    );

    const cliente = aplicacionBackend.get(ClienteAuditoriaService);
    const destinoOriginal = cliente.configuracion.url;
    try {
      cliente.configuracion.url = await servidorControlado((_req, res) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.write('{');
      });
      const inicioTimeout = Date.now();
      await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
      assert.ok(
        Date.now() - inicioTimeout >= 2500 && Date.now() - inicioTimeout < 5500,
      );
      cliente.configuracion.url = await servidorControlado((_req, res) =>
        res.end('x'.repeat(1024 * 1024 + 1)),
      );
      await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
      cliente.configuracion.url = await servidorControlado((_req, res) => {
        res.writeHead(302, { location: urlAudit + '/health' });
        res.end();
      });
      await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
      cliente.configuracion.url = await servidorControlado((_req, res) =>
        res.end('{"items":[],"token":"prohibido"}'),
      );
      await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
    } finally {
      cliente.configuracion.url = destinoOriginal;
    }
    console.log(
      'Correcto: timeout real HTTP, cuerpo excesivo, redirección y respuesta fuera de contrato.',
    );

    for (const [db, tabla] of [
      [principal, 'users'],
      [persistencia, 'audit_events'],
    ]) {
      let liberar, confirmar;
      const retenido = new Promise((resolve) => {
        liberar = resolve;
      });
      const adquirido = new Promise((resolve) => {
        confirmar = resolve;
      });
      const bloqueo = db.$transaction(
        async (tx) => {
          if (tabla === 'users')
            await tx.$executeRaw`LOCK TABLE "users" IN ACCESS EXCLUSIVE MODE`;
          else
            await tx.$executeRaw`LOCK TABLE "audit_events" IN ACCESS EXCLUSIVE MODE`;
          confirmar();
          await retenido;
        },
        { timeout: 10000 },
      );
      try {
        await Promise.race([adquirido, bloqueo]);
        const inicioSql = Date.now();
        await respuesta('/audit/events', {
          token: tokens.auditor,
          estado: 503,
        });
        assert.ok(Date.now() - inicioSql < 5500);
      } finally {
        liberar();
        await bloqueo;
      }
      await respuesta('/audit/events', { token: tokens.auditor });
    }
    console.log(
      'Correcto: timeout SQL real de identidad/auditoría y recuperación tras liberar bloqueos.',
    );

    await iniciarAudit(randomBytes(32).toString('base64url'));
    await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
    await iniciarAudit();
    await iniciarAudit(tokenInterno, false);
    await respuesta('/internal/audit/events', {
      interna: true,
      token: tokenInterno,
      estado: 404,
    });
    await respuesta('/health', { interna: true });
    await iniciarAudit();
    await cerrar(aplicacionAudit);
    await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
    await iniciarAudit();
    await compose(['stop', 'audit-db']);
    const inicio = Date.now();
    await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
    assert.ok(Date.now() - inicio < 5500);
    await respuesta('/health', { interna: true });
    await respuesta('/health/ready', { interna: true, estado: 503 });
    await compose(['up', '-d', '--wait', '--wait-timeout', '60', 'audit-db']);
    const urlAnterior = urlAuditoria;
    await actualizarPuertos();
    if (urlAnterior !== urlAuditoria) {
      await persistencia.$disconnect();
      persistencia = new PrismaAudit(urlAuditoria);
      await iniciarAudit();
      console.log(
        'audit-db cambió puerto dinámico: cliente de prueba y servicio recreados explícitamente.',
      );
    }
    await hasta(async () => {
      const r = await fetch(urlBackend + '/audit/events', {
        headers: { authorization: 'Bearer ' + tokens.auditor },
        signal: AbortSignal.timeout(5000),
      });
      return r.status === 200;
    }, 'recuperación audit-db');
    await compose(['stop', 'postgres']);
    await respuesta('/audit/events', { token: tokens.auditor, estado: 503 });
    await compose(['up', '-d', '--wait', '--wait-timeout', '60', 'postgres']);
    const principalAnterior = urlPrincipal;
    await actualizarPuertos();
    if (urlPrincipal !== principalAnterior) {
      await cerrar(aplicacionBackend);
      aplicacionBackend = null;
      await iniciarBackend();
      const nuevo = new PrismaClient({
        adapter: new PrismaPg({ connectionString: urlPrincipal }),
      });
      await principal.$disconnect();
      principal = nuevo;
      tokens.auditor = await login(auditor);
      console.log(
        'postgres cambió puerto dinámico: backend de prueba recreado explícitamente.',
      );
    }
    await hasta(async () => {
      const r = await fetch(urlBackend + '/audit/events', {
        headers: { authorization: 'Bearer ' + tokens.auditor },
        signal: AbortSignal.timeout(5000),
      });
      return r.status === 200;
    }, 'recuperación identidad');
    console.log(
      'Correcto: credencial rechazada, consultas desactivadas, caída real del servicio/bases y recuperación.',
    );
    console.log(
      'Verificación de consultas y seguridad completada. No acredita carga, despliegue cloud ni recorrido completo #279.',
    );
  } finally {
    for (const servidor of servidoresControlados) {
      servidor.closeAllConnections();
      await new Promise((resolve) => servidor.close(resolve));
    }
    for (const app of [...aplicaciones].reverse())
      await cerrar(app).catch(() => undefined);
    await principal?.$disconnect().catch(() => undefined);
    await persistencia?.$disconnect().catch(() => undefined);
    if (composeBase)
      await compose(['down', '--remove-orphans']).catch(() => undefined);
    for (const [clave, valor] of Object.entries(anteriorEntorno)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
    console.log(
      'Contenedores retirados sin borrar volúmenes. Configuración temporal de migraciones conservada para diagnóstico local.',
    );
  }
}
verificar().catch((error) => {
  console.error(
    'Verificación de consultas incompleta; revisar el último caso mostrado.',
  );
  if (error instanceof assert.AssertionError) console.error(error.message);
  else
    console.error(
      'Fallo de entorno o servicio (' +
        (error?.code ?? error?.name ?? 'Error') +
        ').',
    );
  process.exitCode = 1;
});
