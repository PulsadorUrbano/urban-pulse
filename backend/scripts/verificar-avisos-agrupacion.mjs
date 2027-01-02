// Avisos de un grupo de principio a fin (#342): backend y notification-service compilados, en
// procesos separados, con PostgreSQL, RabbitMQ y Mailpit temporales. Expo es un servidor local.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { promisify } from 'node:util';
import { connect } from 'amqplib';
import { backend } from './base-desechable.mjs';

const ejecutar = promisify(execFile);
const docker = async (...argumentos) =>
  (await ejecutar('docker', argumentos)).stdout.trim();
const servicio = join(backend, '../notification-service');
const sufijo = randomUUID().slice(0, 8);
const nombre = (parte) => `avisos-agrupacion-${sufijo}-${parte}`;
const contenedores = ['backend-db', 'notificaciones-db', 'rabbitmq', 'mailpit'];
// Carpeta vacía: así no se carga ningún .env local.
const temporal = await mkdtemp(join(tmpdir(), 'avisos-agrupacion-'));
const procesos = [];

async function esperarHasta(descripcion, comprobar, segundos = 120) {
  const limite = Date.now() + segundos * 1000;
  for (;;) {
    const resultado = await Promise.resolve()
      .then(comprobar)
      .catch(() => undefined);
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

function arrancar(argumentos, entorno) {
  const proceso = spawn(process.execPath, argumentos, {
    cwd: temporal,
    env: { PATH: process.env.PATH, ...entorno },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proceso.registro = '';
  for (const salida of [proceso.stdout, proceso.stderr])
    salida.on('data', (dato) => (proceso.registro += dato));
  procesos.push(proceso);
  return proceso;
}

const pushes = [];
const expo = createServer(async (peticion, respuesta) => {
  let cuerpo = '';
  for await (const parte of peticion) cuerpo += parte;
  const recibos = peticion.url.endsWith('/getReceipts');
  if (!recibos) pushes.push(JSON.parse(cuerpo));
  respuesta.setHeader('Content-Type', 'application/json');
  respuesta.end(
    JSON.stringify({ data: recibos ? {} : { status: 'ok', id: randomUUID() } }),
  );
}).listen(0, '127.0.0.1');
await once(expo, 'listening');

const claves = [
  'bdBackend',
  'bdAvisos',
  'rabbit',
  'smtp',
  'buzon',
  'api',
  'avisos',
];
const puertos = Object.fromEntries(
  await Promise.all(claves.map(async (clave) => [clave, await puertoLibre()])),
);
const urlBdBackend = `postgresql://prueba:prueba@127.0.0.1:${puertos.bdBackend}/prueba`;
const urlBdAvisos = `postgresql://prueba:prueba@127.0.0.1:${puertos.bdAvisos}/prueba`;
const urlRabbit = `amqp://prueba:prueba@127.0.0.1:${puertos.rabbit}/audit`;
const tokenInterno = randomBytes(32).toString('base64url');
const sql = (base, consulta) =>
  docker(
    'exec',
    nombre(base),
    'psql',
    '-XAt',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'prueba',
    '-c',
    consulta,
  );

try {
  const publicar = (externo, interno) => [
    '--publish',
    `127.0.0.1:${externo}:${interno}`,
  ];
  const crear = (parte, ...argumentos) =>
    docker('run', '--detach', '--name', nombre(parte), ...argumentos);
  const postgres = ['USER', 'PASSWORD', 'DB'].flatMap((dato) => [
    '--env',
    `POSTGRES_${dato}=prueba`,
  ]);
  const rabbitmq = ['USER=prueba', 'PASS=prueba', 'VHOST=audit'].flatMap(
    (dato) => ['--env', `RABBITMQ_DEFAULT_${dato}`],
  );
  await Promise.all([
    crear(
      'backend-db',
      ...publicar(puertos.bdBackend, 5432),
      ...postgres,
      'imresamu/postgis:16-3.5-bookworm',
    ),
    crear(
      'notificaciones-db',
      ...publicar(puertos.bdAvisos, 5432),
      ...postgres,
      'postgres:16-alpine',
    ),
    crear(
      'rabbitmq',
      ...publicar(puertos.rabbit, 5672),
      ...rabbitmq,
      'rabbitmq:4-management-alpine',
    ),
    crear(
      'mailpit',
      ...[...publicar(puertos.smtp, 1025), ...publicar(puertos.buzon, 8025)],
      ...['--env', 'MP_DISABLE_VERSION_CHECK=true', 'axllent/mailpit:v1.35'],
    ),
  ]);
  await Promise.all([
    // Por TCP: durante la preparación inicial solo se admite el acceso local.
    ...['backend-db', 'notificaciones-db'].map((base) =>
      esperarHasta(base, () =>
        docker(
          'exec',
          nombre(base),
          'psql',
          '-h',
          '127.0.0.1',
          '-U',
          'prueba',
          '-c',
          'SELECT 1',
        ),
      ),
    ),
    esperarHasta('RabbitMQ', async () => {
      await (await connect(urlRabbit, { timeout: 2000 })).close();
      return true;
    }),
  ]);
  const migrar = (carpeta, entorno) =>
    ejecutar(
      'pnpm',
      ['exec', 'prisma', 'migrate', 'deploy', '--config', 'prisma7.config.ts'],
      {
        cwd: carpeta,
        env: { ...process.env, ...entorno },
      },
    );
  await Promise.all([
    migrar(backend, { DATABASE_URL: urlBdBackend }),
    migrar(servicio, { NOTIFICATIONS_DATABASE_URL: urlBdAvisos }),
  ]);

  const origen = `http://127.0.0.1:${puertos.api}`;
  const api = arrancar([join(backend, 'dist/main.js')], {
    PORT: puertos.api,
    NODE_ENV: 'development',
    DATABASE_URL: urlBdBackend,
    JWT_SECRET: randomBytes(32).toString('base64url'),
    JWT_EXPIRES_IN: '1h',
    AUDIT_PUBLISHER_ENABLED: 'true',
    AUDIT_RABBITMQ_URL: urlRabbit,
    NOTIFICATIONS_INTERNAL_TOKEN: tokenInterno,
    INCIDENT_GROUPING_ENABLED: 'true',
    CONTEXT_SERVICE_ENABLED: 'false',
    // Sin consultas externas: la dirección se envía con la incidencia.
    NOMINATIM_ENDPOINT: 'http://127.0.0.1:1/',
  });
  await esperarHasta('backend', async () => {
    assert.equal(api.exitCode, null);
    return (
      (await fetch(`${origen}/devices/push-token`, { method: 'PUT' }))
        .status === 401
    );
  });

  // Solo se desvían las peticiones a Expo; el resto del servicio es el de producción.
  const desvio = `const real = globalThis.fetch;
    globalThis.fetch = (url, opciones) => real(String(url).replace('https://exp.host', 'http://127.0.0.1:${expo.address().port}'), opciones);`;
  const notificaciones = arrancar(
    [
      '--import',
      `data:text/javascript,${encodeURIComponent(desvio)}`,
      join(servicio, 'dist/main.js'),
    ],
    {
      PORT: puertos.avisos,
      NOTIFICATIONS_DATABASE_URL: urlBdAvisos,
      NOTIFICATIONS_CONSUMER_ENABLED: 'true',
      NOTIFICATIONS_RABBITMQ_URL: urlRabbit,
      NOTIFICATIONS_BACKEND_URL: origen,
      NOTIFICATIONS_INTERNAL_TOKEN: tokenInterno,
      NOTIFICATIONS_EMAIL_ENABLED: 'true',
      NOTIFICATIONS_SMTP_URL: `smtp://127.0.0.1:${puertos.smtp}`,
      NOTIFICATIONS_EMAIL_FROM: 'Urban Pulse <avisos@urbanpulse.example>',
      NOTIFICATIONS_PUSH_ENABLED: 'true',
    },
  );
  await esperarHasta('notificaciones', () =>
    notificaciones.registro.includes('Consumidor de eventos conectado'),
  );

  // Las cuentas nuevas reutilizan las contraseñas de prueba de admin y ciudadano.
  const [TEO, TINA, ANA, departmentId, teamId] = Array.from({ length: 5 }, () =>
    randomUUID(),
  );
  const usuario = (id, alias, rol, copia) =>
    `INSERT INTO users (id, username, email, password, role) SELECT '${id}', '${alias}', '${alias}@urbanpulse.dev', password, '${rol}' FROM users WHERE username = '${copia}';`;
  await sql(
    'backend-db',
    `${usuario(TEO, 'teo', 'technician', 'admin')} ${usuario(TINA, 'tina', 'technician', 'admin')} ${usuario(ANA, 'ana', 'civic', 'ciudadano')}
     INSERT INTO citizens (user_id) VALUES ('${ANA}');
     INSERT INTO "Department" (id, name) VALUES ('${departmentId}', 'Alumbrado');
     INSERT INTO "Team" (id, name, "departmentId") VALUES ('${teamId}', 'Turno 1', '${departmentId}');
     INSERT INTO "TeamMember" ("userId", "teamId", "isTechnician") VALUES ('${TEO}', '${teamId}', true), ('${TINA}', '${teamId}', true);`,
  );

  async function pedir(metodo, ruta, token, cuerpo) {
    const respuesta = await fetch(`${origen}/${ruta}`, {
      method: metodo,
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: cuerpo && JSON.stringify(cuerpo),
    });
    const texto = await respuesta.text();
    assert.ok(respuesta.ok, `${metodo} ${ruta}: ${respuesta.status} ${texto}`);
    return texto ? JSON.parse(texto) : undefined;
  }
  const entrar = async (alias, password) =>
    (
      await pedir('POST', 'auth/login', null, {
        usernameOrEmail: alias,
        password,
      })
    ).accessToken;
  const [admin, teo, ana, luis] = await Promise.all([
    entrar('admin', 'admin'),
    entrar('teo', 'admin'),
    entrar('ana', 'ciudadano'),
    entrar('ciudadano', 'ciudadano'),
  ]);
  const MOVIL = {
    ana: 'ExponentPushToken[ana]',
    luis: 'ExponentPushToken[luis]',
  };
  await pedir('PUT', 'devices/push-token', ana, { token: MOVIL.ana });
  await pedir('PUT', 'devices/push-token', luis, { token: MOVIL.luis });

  const reportar = async (token, title) =>
    (
      await pedir('POST', 'incidents', token, {
        title,
        latitude: 36.72,
        longitude: -4.42,
        address: {
          street: 'Calle de prueba',
          zipCode: '29001',
          district: 'centro',
        },
      })
    ).id;
  const version = async (id) =>
    (await pedir('GET', `incidents/${id}`, admin)).version;
  const unir = async (principal, childId) =>
    pedir('POST', `incidents/${principal}/merge`, admin, {
      childId,
      expectedVersion: await version(principal),
      expectedChildVersion: await version(childId),
      reason: 'Mismo problema',
    });
  const cambiar = (id, status, token) =>
    pedir('PATCH', `incidents/${id}/status`, token, {
      status,
      cause: 'Prueba',
    });
  const asignar = (id, technicianId) =>
    pedir('PATCH', `incidents/${id}/assignment`, admin, {
      departmentId,
      teamId,
      technicianId,
    });

  /** Espera a que no quede ningún evento ni aviso por tramitar y devuelve los correos nuevos. */
  let leidos = 0;
  async function avisosNuevos() {
    await esperarHasta('eventos y avisos tramitados', async () => {
      const [eventos, procesados, pendientes] = await Promise.all([
        sql('backend-db', 'SELECT count(*) FROM audit_outbox'),
        sql('notificaciones-db', 'SELECT count(*) FROM processed_events'),
        sql(
          'notificaciones-db',
          `SELECT count(*) FROM notifications WHERE status = 'pending'`,
        ),
      ]);
      return eventos === procesados && pendientes === '0';
    });
    assert.equal(
      await sql(
        'notificaciones-db',
        `SELECT count(*) FROM notifications WHERE status = 'failed'`,
      ),
      '0',
    );
    const { messages } = await (
      await fetch(`http://127.0.0.1:${puertos.buzon}/api/v1/messages?limit=500`)
    ).json();
    const nuevos = messages.slice(0, messages.length - leidos);
    leidos = messages.length;
    return nuevos
      .map(
        ({ Subject, To }) =>
          `${Subject} -> ${To.map(({ Address }) => Address.split('@')[0]).join()}`,
      )
      .sort();
  }

  // Luis tiene dos reportes en el grupo; Ana, uno al principio y otro que llega tarde.
  const principal = await reportar(luis, 'Reporte A');
  const deAna = await reportar(ana, 'Reporte B');
  const deLuis = await reportar(luis, 'Reporte C');
  const tardia = await reportar(ana, 'Reporte D');
  assert.equal((await avisosNuevos()).length, 4 * 3);

  await unir(principal, deAna);
  await unir(principal, deLuis);
  assert.deepEqual(await avisosNuevos(), []);
  console.log('Correcto: unir no avisa a nadie');

  await cambiar(principal, 'validated', admin);
  await asignar(principal, TEO);
  assert.deepEqual(await avisosNuevos(), [
    'Incidencia asignada: «Reporte A» -> teo',
  ]);
  console.log(
    'Correcto: asignar un grupo de tres envía un solo correo al técnico',
  );

  await unir(principal, tardia);
  assert.equal(
    (await pedir('GET', `incidents/${tardia}`, admin)).technicianId,
    TEO,
  );
  assert.deepEqual(await avisosNuevos(), []);
  console.log(
    'Correcto: unir una hija a una principal ya asignada no repite el correo',
  );

  await asignar(principal, TINA);
  assert.deepEqual(await avisosNuevos(), [
    'Incidencia asignada: «Reporte A» -> tina',
  ]);
  await asignar(principal, TEO);
  assert.deepEqual(await avisosNuevos(), [
    'Incidencia asignada: «Reporte A» -> teo',
  ]);
  console.log('Correcto: reasignar el grupo avisa una vez al nuevo técnico');

  await cambiar(principal, 'in_progress', teo);
  await avisosNuevos();
  // Con RabbitMQ caído se puede resolver y los avisos llegan al recuperarse.
  await docker('stop', nombre('rabbitmq'));
  await cambiar(principal, 'resolved', teo);
  assert.equal(
    await sql(
      'backend-db',
      `SELECT count(*) FROM audit_outbox WHERE evento->'changes'->'status'->>'after' = 'resolved'`,
    ),
    '4',
  );
  assert.equal(pushes.length, 0);
  await docker('start', nombre('rabbitmq'));
  assert.deepEqual(await avisosNuevos(), [
    'Incidencia resuelta: «Reporte A» -> ciudadano',
    'Incidencia resuelta: «Reporte B» -> ana',
    'Incidencia resuelta: «Reporte C» -> ciudadano',
    'Incidencia resuelta: «Reporte D» -> ana',
  ]);
  // Cada push abre la incidencia de quien lo recibe, nunca la de otra persona.
  assert.deepEqual(
    pushes.map(({ to, data }) => `${to} ${data.incidentId}`).sort(),
    [
      `${MOVIL.luis} ${principal}`,
      `${MOVIL.ana} ${deAna}`,
      `${MOVIL.luis} ${deLuis}`,
      `${MOVIL.ana} ${tardia}`,
    ].sort(),
  );
  for (const [token, id] of [
    [ana, deAna],
    [ana, tardia],
    [luis, deLuis],
    [luis, principal],
  ])
    assert.equal(
      (await pedir('GET', `incidents/${id}`, token)).status,
      'resolved',
    );
  console.log(
    'Correcto: resolver el grupo con RabbitMQ caído avisa después por cada reporte, por correo y push, con su propio enlace',
  );

  await pedir('POST', `incidents/${principal}/children/${deAna}/split`, admin, {
    expectedChildVersion: await version(deAna),
    reason: 'Era otra farola',
  });
  await cambiar(principal, 'closed', admin);
  assert.deepEqual(await avisosNuevos(), []);
  await cambiar(deAna, 'reopened', admin);
  await asignar(deAna, TINA);
  assert.deepEqual(await avisosNuevos(), [
    'Incidencia asignada: «Reporte B» -> tina',
  ]);
  assert.equal(pushes.length, 4);
  console.log(
    'Correcto: separar no avisa y la incidencia separada vuelve a avisar por su cuenta',
  );
} catch (error) {
  for (const { registro } of procesos) console.error(registro.slice(-3000));
  throw error;
} finally {
  for (const proceso of procesos) {
    if (proceso.exitCode !== null) continue;
    proceso.kill('SIGTERM');
    await once(proceso, 'exit');
  }
  expo.close();
  await docker('rm', '--force', '--volumes', ...contenedores.map(nombre)).catch(
    () => undefined,
  );
  await rm(temporal, { recursive: true });
}
