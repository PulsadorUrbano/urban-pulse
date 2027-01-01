import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as esperar } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';

const ejecutar = promisify(execFile);
const backend = fileURLToPath(new URL('../', import.meta.url));
const migracion = '20270102000000_agrupacion_incidencias';
const base = `agrupacion_${randomUUID().replaceAll('-', '')}`;
const temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-agrupacion-'));
const migraciones = join(temporal, 'migraciones');
const entornoVacio = join(temporal, 'compose.env');

async function compose(...argumentos) {
  const { stdout } = await ejecutar('docker', [
    'compose',
    '--file',
    join(backend, 'test/auditoria/postgres/compose.yml'),
    '--project-name',
    'urbanpulse-agrupacion-verificacion',
    '--env-file',
    entornoVacio,
    ...argumentos,
  ]);
  return stdout.trim();
}

let prisma;
try {
  await writeFile(entornoVacio, '');
  await compose('up', '-d', '--wait', '--wait-timeout', '90', 'postgres');
  await compose(
    'exec', '-T', 'postgres', 'psql', '-X', '-v', 'ON_ERROR_STOP=1',
    '-U', 'outbox_check', '-d', 'outbox_check',
    '-c', `CREATE DATABASE "${base}"`,
  );
  const puerto = (await compose('port', 'postgres', '5432')).match(
    /^127\.0\.0\.1:(\d+)$/,
  )?.[1];
  assert.ok(puerto, 'Puerto local de PostgreSQL no reconocido');
  const url = `postgresql://outbox_check:outbox_check_password@127.0.0.1:${puerto}/${base}`;

  const configuracion = join(temporal, 'prisma.config.mjs');
  await writeFile(
    configuracion,
    `export default ${JSON.stringify({
      schema: join(backend, 'prisma/schema.prisma'),
      migrations: { path: migraciones },
      datasource: { url },
    })};`,
  );
  const prismaCli = (...argumentos) =>
    ejecutar(
      process.execPath,
      [
        join(backend, 'node_modules/prisma/build/index.js'),
        ...argumentos,
        '--config',
        configuracion,
      ],
      { cwd: backend, env: { ...process.env, DATABASE_URL: url } },
    );

  // Primero solo las migraciones anteriores, para comprobar que se conservan los datos.
  const origen = join(backend, 'prisma/migrations');
  for (const nombre of await readdir(origen)) {
    if (nombre < migracion || nombre === 'migration_lock.toml')
      await cp(join(origen, nombre), join(migraciones, nombre), {
        recursive: true,
      });
  }
  await prismaCli('migrate', 'deploy');

  prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  const ciudadano = randomUUID();
  const admin = randomUUID();
  await prisma.$executeRaw`INSERT INTO users (id, username, email, password, role) VALUES
    (${ciudadano}::uuid, 'ciudadano_prueba', 'ciudadano@example.invalid', 'no_utilizada', 'civic'),
    (${admin}::uuid, 'admin_prueba', 'admin@example.invalid', 'no_utilizada', 'admin')`;
  await prisma.$executeRaw`INSERT INTO citizens (user_id) VALUES (${ciudadano}::uuid)`;

  async function crear() {
    const id = randomUUID();
    await prisma.$transaction([
      prisma.$executeRaw`INSERT INTO "Incident" (id, title, "civicId") VALUES (${id}::uuid, 'Incidencia de prueba', ${ciudadano}::uuid)`,
      prisma.$executeRaw`INSERT INTO "IncidentLocation" ("incidentId", latitude, longitude) VALUES (${id}::uuid, 36.72, -4.42)`,
    ]);
    return id;
  }
  const leerDatos = () =>
    prisma.$queryRaw`SELECT (to_jsonb(i) - 'principalId')::text AS incidencia, to_jsonb(l)::text AS ubicacion
      FROM "Incident" i JOIN "IncidentLocation" l ON l."incidentId" = i.id ORDER BY i.id`;

  for (let i = 0; i < 10; i++) await crear();
  const anteriores = await leerDatos();
  await cp(join(origen, migracion), join(migraciones, migracion), {
    recursive: true,
  });
  await prismaCli('migrate', 'deploy');
  await prismaCli('migrate', 'deploy');
  assert.deepEqual(await leerDatos(), anteriores);
  assert.equal(
    await prisma.incident.count({ where: { principalId: null } }),
    10,
  );
  console.log('Correcto: la migración conserva los datos y es reaplicable.');

  const unir = (hija, principal, cliente = prisma) =>
    cliente.$executeRaw`UPDATE "Incident" SET "principalId" = ${principal}::uuid WHERE id = ${hija}::uuid`;
  const leerPrincipal = async (id) =>
    (await prisma.incident.findUniqueOrThrow({ where: { id } })).principalId;

  const principal = await crear();
  const hija = await crear();
  const otra = await crear();
  await unir(hija, principal);
  await unir(otra, principal);
  assert.equal(
    await prisma.incident.count({ where: { principalId: principal } }),
    2,
  );
  const suelta = await crear();
  await assert.rejects(unir(suelta, suelta), /Incident_principal_distinta_check/);
  await assert.rejects(unir(suelta, randomUUID()), /Incident_principalId_fkey/);
  await assert.rejects(unir(suelta, hija), /ya pertenece a otra/);
  await assert.rejects(unir(principal, suelta), /tiene incidencias hijas/);
  await unir(otra, null);
  assert.equal(await leerPrincipal(otra), null);
  console.log('Correcto: un solo nivel, sin autorreferencias y separable.');

  // Mientras una transacción abierta une a con b, otra intenta encadenar el grupo.
  async function competir(primera, segunda, error) {
    let avisar;
    const hecha = new Promise((resolver) => (avisar = resolver));
    const ganadora = prisma.$transaction(async (tx) => {
      await unir(...primera, tx);
      avisar();
      await esperar(500);
    });
    await hecha;
    await Promise.all([ganadora, assert.rejects(unir(...segunda), error)]);
    assert.equal(await leerPrincipal(primera[0]), primera[1]);
    assert.equal(await leerPrincipal(segunda[0]), null);
  }
  const [a, b, c] = [await crear(), await crear(), await crear()];
  await competir([a, b], [c, a], /ya pertenece a otra/);
  const [d, e, f] = [await crear(), await crear(), await crear()];
  await competir([f, d], [d, e], /tiene incidencias hijas/);
  console.log('Correcto: las uniones concurrentes no encadenan grupos.');

  const cambio = await prisma.cambioAgrupacion.create({
    data: {
      incidenciaId: hija,
      principalId: principal,
      actorId: admin,
      tipo: 'union',
      motivo: 'Mismo problema',
    },
  });
  const donde = { where: { id: cambio.id } };
  await assert.rejects(
    prisma.cambioAgrupacion.update({ ...donde, data: { motivo: 'Otro' } }),
    /historial es inmutable/,
  );
  await assert.rejects(
    prisma.cambioAgrupacion.delete(donde),
    /historial es inmutable/,
  );
  await assert.rejects(
    prisma.$executeRaw`TRUNCATE grouping_changes`,
    /historial es inmutable/,
  );
  await assert.rejects(
    prisma.cambioAgrupacion.create({
      data: {
        incidenciaId: hija,
        principalId: principal,
        actorId: admin,
        tipo: 'union',
        motivo: '  ',
      },
    }),
    /grouping_changes_motivo_check/,
  );
  console.log('Correcto: el historial exige motivo y es inmutable.');
  console.log(`Base de evidencias conservada: ${base}.`);
} finally {
  await prisma?.$disconnect();
  // Retira solo los contenedores de este proyecto aislado; conserva el volumen.
  await compose('down').finally(() =>
    rm(temporal, { recursive: true, force: true }),
  );
}
