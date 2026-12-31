// Prueba de principio a fin: backend y notificaciones compilados y en procesos separados, con
// PostgreSQL, RabbitMQ y Mailpit temporales en Docker. Expo se sustituye por un servidor local.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { connect } from 'amqplib';

const ejecutar = promisify(execFile);
const docker = async (...argumentos) => (await ejecutar('docker', argumentos)).stdout.trim();
const servicio = fileURLToPath(new URL('../', import.meta.url));
const backend = join(servicio, '../backend');
const sufijo = randomUUID().slice(0, 8);
const nombre = (parte) => `notificaciones-flujo-${sufijo}-${parte}`;
const contenedores = ['backend-db', 'notificaciones-db', 'rabbitmq', 'mailpit'];
// Carpeta vacía: así no se carga ningún .env local.
const temporal = await mkdtemp(join(tmpdir(), 'notificaciones-flujo-'));

const TITULO = 'Farola rota en la plaza';
const TECNICO = randomUUID();
const TOKEN_MOVIL = 'ExponentPushToken[movil-de-prueba]';
const procesos = new Set();
const arranquesNotificaciones = [];

async function esperarHasta(descripcion, comprobar, segundos = 60) {
  const limite = Date.now() + segundos * 1000;
  for (;;) {
    const resultado = await Promise.resolve().then(comprobar).catch(() => undefined);
    if (resultado) return resultado;
    if (Date.now() > limite) throw new Error(`Tiempo agotado: ${descripcion}.`);
    await pausa(200);
  }
}

async function puertoLibre() {
  const servidor = createServer().listen(0, '127.0.0.1');
  await once(servidor, 'listening');
  const { port } = servidor.address();
  servidor.close();
  await once(servidor, 'close');
  return port;
}

function arrancarProceso(argumentos, entorno) {
  const proceso = spawn(process.execPath, argumentos, {
    cwd: temporal,
    env: { PATH: process.env.PATH, ...entorno },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proceso.registro = '';
  for (const salida of [proceso.stdout, proceso.stderr]) {
    salida.on('data', (dato) => (proceso.registro += dato));
  }
  procesos.add(proceso);
  return proceso;
}

async function detener(proceso) {
  procesos.delete(proceso);
  if (proceso.exitCode !== null || proceso.signalCode !== null) return;
  proceso.kill('SIGTERM');
  await once(proceso, 'exit');
}

const expo = { pushes: [], recibos: {} };
const servidorExpo = createServer(async (peticion, respuesta) => {
  let cuerpo = '';
  for await (const parte of peticion) cuerpo += parte;
  const datos = JSON.parse(cuerpo);
  respuesta.setHeader('Content-Type', 'application/json');
  if (peticion.url.endsWith('/getReceipts')) {
    respuesta.end(JSON.stringify({ data: expo.recibos }));
    return;
  }
  const id = randomUUID();
  expo.pushes.push({ id, ...datos });
  respuesta.end(JSON.stringify({ data: { status: 'ok', id } }));
}).listen(0, '127.0.0.1');
await once(servidorExpo, 'listening');

const puertos = Object.fromEntries(
  await Promise.all(
    ['bdBackend', 'bdAvisos', 'rabbit', 'smtp', 'buzon', 'api', 'avisos'].map(async (clave) => [
      clave,
      await puertoLibre(),
    ]),
  ),
);
const urlBdBackend = `postgresql://prueba:prueba@127.0.0.1:${puertos.bdBackend}/prueba`;
const urlBdAvisos = `postgresql://prueba:prueba@127.0.0.1:${puertos.bdAvisos}/prueba`;
const urlRabbit = `amqp://prueba:prueba@127.0.0.1:${puertos.rabbit}/audit`;
const tokenInterno = randomBytes(32).toString('base64url');

const sql = async (base, consulta) =>
  docker('exec', nombre(base), 'psql', '-XAt', '-v', 'ON_ERROR_STOP=1', '-U', 'prueba', '-c', consulta);
const avisos = async (incidencia) =>
  (
    await sql(
      'notificaciones-db',
      `SELECT type, channel, status, count(*) FROM notifications WHERE incident_id = '${incidencia}' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
    )
  )
    .split('\n')
    .filter(Boolean);
const procesados = async () => Number(await sql('notificaciones-db', 'SELECT count(*) FROM processed_events'));

const correos = async (asunto) => {
  const { messages } = await (
    await fetch(`http://127.0.0.1:${puertos.buzon}/api/v1/messages?limit=200`)
  ).json();
  return messages
    .filter(({ Subject }) => Subject.startsWith(asunto))
    .map(({ To }) => To.map(({ Address }) => Address).join())
    .sort();
};

async function pedir(metodo, ruta, cuerpo, token, estado) {
  const respuesta = await fetch(`http://127.0.0.1:${puertos.api}/${ruta}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
  const texto = await respuesta.text();
  assert.equal(respuesta.status, estado, `${metodo} ${ruta}: ${texto}`);
  return texto ? JSON.parse(texto) : undefined;
}

const arrancarNotificaciones = async () => {
  // Solo se desvían las peticiones a Expo; el resto del servicio es el de producción.
  const desvio = `const real = globalThis.fetch;
    globalThis.fetch = (url, opciones) => real(String(url).replace('https://exp.host', 'http://127.0.0.1:${servidorExpo.address().port}'), opciones);`;
  const proceso = arrancarProceso(
    ['--import', `data:text/javascript,${encodeURIComponent(desvio)}`, join(servicio, 'dist/main.js')],
    {
      PORT: puertos.avisos,
      NOTIFICATIONS_DATABASE_URL: urlBdAvisos,
      NOTIFICATIONS_CONSUMER_ENABLED: 'true',
      NOTIFICATIONS_RABBITMQ_URL: urlRabbit,
      NOTIFICATIONS_BACKEND_URL: `http://127.0.0.1:${puertos.api}`,
      NOTIFICATIONS_INTERNAL_TOKEN: tokenInterno,
      NOTIFICATIONS_EMAIL_ENABLED: 'true',
      NOTIFICATIONS_SMTP_URL: `smtp://127.0.0.1:${puertos.smtp}`,
      NOTIFICATIONS_EMAIL_FROM: 'Urban Pulse <avisos@urbanpulse.example>',
      NOTIFICATIONS_PUSH_ENABLED: 'true',
    },
  );
  arranquesNotificaciones.push(proceso);
  await esperarHasta('notificaciones conectado a RabbitMQ', () => {
    if (proceso.exitCode !== null) throw new Error('Notificaciones se ha detenido.');
    return proceso.registro.includes('Consumidor de eventos conectado');
  });
  return proceso;
};

let rabbit;
let notificaciones;
try {
  const publicar = (externo, interno) => ['--publish', `127.0.0.1:${externo}:${interno}`];
  const crear = (parte, ...argumentos) => docker('run', '--detach', '--name', nombre(parte), ...argumentos);
  const postgres = ['USER', 'PASSWORD', 'DB'].flatMap((dato) => ['--env', `POSTGRES_${dato}=prueba`]);
  await Promise.all([
    crear('backend-db', ...publicar(puertos.bdBackend, 5432), ...postgres, 'imresamu/postgis:16-3.5-bookworm'),
    crear('notificaciones-db', ...publicar(puertos.bdAvisos, 5432), ...postgres, 'postgres:16-alpine'),
    crear(
      'rabbitmq',
      ...['--hostname', 'flujo-rabbitmq', ...publicar(puertos.rabbit, 5672)],
      ...['--env', 'RABBITMQ_DEFAULT_USER=prueba', '--env', 'RABBITMQ_DEFAULT_PASS=prueba'],
      ...['--env', 'RABBITMQ_DEFAULT_VHOST=audit', 'rabbitmq:4-management-alpine'],
    ),
    crear(
      'mailpit',
      ...[...publicar(puertos.smtp, 1025), ...publicar(puertos.buzon, 8025)],
      ...['--env', 'MP_DISABLE_VERSION_CHECK=true', 'axllent/mailpit:v1.35'],
    ),
  ]);
  const esperarRabbit = () =>
    esperarHasta('RabbitMQ', async () => {
      const conexion = await connect(urlRabbit, { timeout: 2000 });
      await conexion.close();
      return true;
    });
  await Promise.all([
    // Por TCP: durante la preparación inicial solo se admite el acceso local.
    ...['backend-db', 'notificaciones-db'].map((base) =>
      esperarHasta(base, () =>
        docker('exec', nombre(base), 'psql', '-h', '127.0.0.1', '-U', 'prueba', '-c', 'SELECT 1'),
      ),
    ),
    esperarRabbit(),
  ]);
  const migrar = (carpeta, entorno) =>
    ejecutar('pnpm', ['exec', 'prisma', 'migrate', 'deploy', '--config', 'prisma7.config.ts'], {
      cwd: carpeta,
      env: { ...process.env, ...entorno },
    });
  await Promise.all([
    migrar(backend, { DATABASE_URL: urlBdBackend }),
    migrar(servicio, { NOTIFICATIONS_DATABASE_URL: urlBdAvisos }),
  ]);

  const api = arrancarProceso([join(backend, 'dist/main.js')], {
    PORT: puertos.api,
    NODE_ENV: 'development',
    DATABASE_URL: urlBdBackend,
    JWT_SECRET: randomBytes(32).toString('base64url'),
    JWT_EXPIRES_IN: '1h',
    AUDIT_PUBLISHER_ENABLED: 'true',
    AUDIT_RABBITMQ_URL: urlRabbit,
    NOTIFICATIONS_INTERNAL_TOKEN: tokenInterno,
    CONTEXT_SERVICE_ENABLED: 'false',
    // Sin consultas externas: la dirección se envía con la incidencia.
    NOMINATIM_ENDPOINT: 'http://127.0.0.1:1/',
  });
  await esperarHasta('backend', async () => {
    if (api.exitCode !== null) throw new Error('El backend se ha detenido.');
    return (await fetch(`http://127.0.0.1:${puertos.api}/devices/push-token`, { method: 'PUT' })).status === 401;
  });
  // El técnico reutiliza la contraseña de prueba del administrador.
  await sql(
    'backend-db',
    `WITH departamento AS (INSERT INTO "Department" (id, name) VALUES ('${randomUUID()}', 'Alumbrado') RETURNING id),
      equipo AS (INSERT INTO "Team" (id, name, "departmentId") SELECT '${randomUUID()}', 'Turno 1', id FROM departamento RETURNING id),
      usuario AS (INSERT INTO users (id, username, email, password, role)
        SELECT '${TECNICO}', 'tecnico', 'tecnico@urbanpulse.dev', password, 'technician' FROM users WHERE username = 'admin' RETURNING id)
      INSERT INTO "TeamMember" ("userId", "teamId", "isTechnician") SELECT usuario.id, equipo.id, true FROM usuario, equipo`,
  );
  const entrar = async (usuario, contrasena = usuario) =>
    (await pedir('POST', 'auth/login', { usernameOrEmail: usuario, password: contrasena }, null, 200)).accessToken;
  const [ciudadano, admin, tecnico] = [
    await entrar('ciudadano'),
    await entrar('admin'),
    await entrar('tecnico', 'admin'),
  ];
  const equipo = await sql('backend-db', 'SELECT "departmentId" || \' \' || id FROM "Team"');
  const [departmentId, teamId] = equipo.split(' ');

  notificaciones = await arrancarNotificaciones();
  await pedir('PUT', 'devices/push-token', { token: TOKEN_MOVIL }, ciudadano, 204);

  const crearIncidencia = async () =>
    (
      await pedir(
        'POST',
        'incidents',
        {
          title: TITULO,
          latitude: 36.72,
          longitude: -4.42,
          address: { street: 'Calle de prueba', zipCode: '29001', district: 'centro' },
        },
        ciudadano,
        201,
      )
    ).id;
  const cambiar = (id, status, token) =>
    pedir('PATCH', `incidents/${id}/status`, { status, cause: 'Prueba' }, token, 200);
  const asignar = (id) =>
    pedir('PATCH', `incidents/${id}/assignment`, { departmentId, teamId, technicianId: TECNICO }, admin, 200);

  // --- Los tres avisos ---
  const incidencia = await crearIncidencia();
  await esperarHasta('correos del alta', async () => (await correos('Nueva incidencia')).length === 2);
  assert.deepEqual(await correos('Nueva incidencia'), ['admin@urbanpulse.dev', 'tecnico@urbanpulse.dev']);
  console.log('Correcto: el alta avisa por correo a todo el personal y no al ciudadano');

  await cambiar(incidencia, 'validated', admin);
  await asignar(incidencia);
  await esperarHasta('correo de la asignación', async () => (await correos('Incidencia asignada')).length > 0);
  await asignar(incidencia);
  await cambiar(incidencia, 'in_progress', tecnico);
  await esperarHasta('eventos sin aviso', async () => (await procesados()) === 5);
  assert.deepEqual(await correos('Incidencia asignada'), ['tecnico@urbanpulse.dev']);
  console.log('Correcto: la asignación avisa al técnico una vez; repetirla o cambiar a otro estado, no');

  await cambiar(incidencia, 'resolved', tecnico);
  const FINAL = ['assigned|email|sent|1', 'created|email|sent|2', 'resolved|email|sent|1', 'resolved|push|sent|1'];
  await esperarHasta('avisos de la resolución', async () => {
    const actuales = await avisos(incidencia);
    return actuales.length === 4 && actuales.every((fila) => fila.includes('|sent|'));
  });
  assert.deepEqual((await avisos(incidencia)).sort(), [...FINAL].sort());
  assert.deepEqual(await correos('Incidencia resuelta'), ['ciudadano@urbanpulse.dev']);
  assert.equal(expo.pushes.length, 1);
  assert.equal(expo.pushes[0].to, TOKEN_MOVIL);
  assert.deepEqual(expo.pushes[0].data, { incidentId: incidencia });
  assert.ok(expo.pushes[0].body.includes(TITULO));
  console.log('Correcto: la resolución avisa al ciudadano por correo y push, que abre su incidencia');

  // --- Evento repetido ---
  rabbit = await connect(urlRabbit);
  const canal = await rabbit.createConfirmChannel();
  const enAuditoria = async () => (await canal.checkQueue('urbanpulse.audit.events')).messageCount;
  await esperarHasta('eventos en auditoría', async () => (await enAuditoria()) === 6);
  const original = JSON.parse(
    await sql('backend-db', `SELECT evento FROM audit_outbox WHERE evento->>'action' = 'incident.status_changed' AND evento->'changes'->'status'->>'after' = 'resolved'`),
  );
  canal.publish('urbanpulse.audit', 'incident.event', Buffer.from(JSON.stringify(original)));
  await canal.waitForConfirms();
  await esperarHasta('repetido consumido', async () => {
    const { messageCount } = await canal.checkQueue('urbanpulse.notifications.events');
    return messageCount === 0 && (await enAuditoria()) === 7;
  });
  await pausa(6000); // Una ronda completa de envíos.
  assert.deepEqual((await avisos(incidencia)).sort(), [...FINAL].sort());
  assert.equal((await correos('Incidencia resuelta')).length, 1);
  assert.equal(expo.pushes.length, 1);
  console.log('Correcto: un evento repetido no duplica avisos y auditoría recibe todos los suyos');

  // --- Notificaciones detenido, y recibo de un móvil que ya no existe ---
  await detener(notificaciones);
  assert.equal(notificaciones.exitCode ?? notificaciones.signalCode, 'SIGTERM');
  const durantePausa = await crearIncidencia();
  await esperarHasta('evento en espera', async () => (await canal.checkQueue('urbanpulse.notifications.events')).messageCount === 1);
  // Los recibos se revisan al arrancar: se adelanta su espera de 15 minutos.
  const prepararRecibo = async (error) => {
    expo.recibos = { [expo.pushes.at(-1).id]: { status: 'error', message: 'x', details: { error } } };
    await sql('notificaciones-db', `UPDATE push_deliveries SET created_at = now() - interval '1 hour'`);
  };
  const entregas = () =>
    sql('notificaciones-db', 'SELECT attempt, status, last_error FROM push_deliveries ORDER BY attempt');
  await prepararRecibo('MessageRateExceeded');
  notificaciones = await arrancarNotificaciones();
  await esperarHasta('avisos tras reiniciar', async () => (await avisos(durantePausa)).join() === 'created|email|sent|2');
  console.log('Correcto: con notificaciones detenido, el evento espera en su cola y se envía al volver');

  await esperarHasta('reintento programado', async () => (await avisos(incidencia)).includes('resolved|push|pending|1'));
  await sql('notificaciones-db', `UPDATE notifications SET next_attempt_at = now() WHERE status = 'pending'`);
  await esperarHasta('push repetido', async () => (await avisos(incidencia)).includes('resolved|push|sent|1'));
  assert.equal(expo.pushes.length, 2);
  assert.equal(await entregas(), '1|failed|MessageRateExceeded\n2|pending|');
  console.log('Correcto: un recibo con un error temporal repite el push y conserva los dos envíos');

  await detener(notificaciones);
  await prepararRecibo('DeviceNotRegistered');
  notificaciones = await arrancarNotificaciones();
  await esperarHasta('recibo revisado', async () => (await entregas()).endsWith('2|failed|DeviceNotRegistered'));
  assert.equal(await sql('backend-db', 'SELECT count(*) FROM push_devices'), '0');
  console.log('Correcto: el recibo de Expo retira del backend el móvil que ya no existe');

  // --- RabbitMQ caído ---
  await rabbit.close();
  rabbit = undefined;
  await docker('stop', nombre('rabbitmq'));
  const sinRabbit = await crearIncidencia();
  await docker('start', nombre('rabbitmq'));
  await esperarRabbit();
  await esperarHasta('avisos tras volver RabbitMQ', async () => (await avisos(sinRabbit)).join() === 'created|email|sent|2', 180);
  console.log('Correcto: con RabbitMQ caído se puede crear la incidencia y su aviso llega después');

  // --- Servidor de correo caído ---
  await docker('stop', '--time', '1', nombre('mailpit'));
  const sinCorreo = await crearIncidencia();
  await esperarHasta('intento fallido', async () =>
    (await sql('notificaciones-db', `SELECT count(*) FROM notifications WHERE incident_id = '${sinCorreo}' AND status = 'pending' AND attempts = 1 AND last_error IS NOT NULL`)) === '2',
  );
  await detener(notificaciones);
  await docker('start', nombre('mailpit'));
  await esperarHasta('Mailpit', async () => (await fetch(`http://127.0.0.1:${puertos.buzon}/readyz`)).ok);
  // Adelanta la espera de un minuto del primer reintento.
  await sql('notificaciones-db', `UPDATE notifications SET next_attempt_at = now() WHERE status = 'pending'`);
  notificaciones = await arrancarNotificaciones();
  await esperarHasta('reintento del correo', async () => (await avisos(sinCorreo)).join() === 'created|email|sent|2');
  console.log('Correcto: un correo que falla queda pendiente y se recupera tras reiniciar');

  const registro = arranquesNotificaciones.map((proceso) => proceso.registro).join('');
  assert.ok(registro.includes('Se reintentará'));
  assert.ok(!registro.includes('@urbanpulse.dev') && !registro.includes('ExponentPushToken') && !registro.includes(TITULO));
  const volcado = await docker('exec', nombre('notificaciones-db'), 'pg_dump', '-U', 'prueba', '--data-only', 'prueba');
  assert.ok(!volcado.includes('@urbanpulse.dev') && !volcado.includes('ExponentPushToken') && !volcado.includes(TITULO));
  console.log('Correcto: ni los logs ni la base de notificaciones contienen correos, tokens o títulos');
  console.log('Verificación completada.');
} catch (error) {
  for (const proceso of procesos) console.error(proceso.registro.slice(-3000));
  throw error;
} finally {
  await rabbit?.close().catch(() => undefined);
  await Promise.all([...procesos].map(detener));
  servidorExpo.close();
  await docker('rm', '--force', '--volumes', ...contenedores.map(nombre)).catch(() => undefined);
  await rm(temporal, { recursive: true });
}
