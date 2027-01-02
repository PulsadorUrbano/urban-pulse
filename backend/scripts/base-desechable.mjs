import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';

const ejecutar = promisify(execFile);
export const backend = fileURLToPath(new URL('../', import.meta.url));

/** Ejecuta una verificación sobre una base nueva de un PostgreSQL aislado, sin usar la habitual. */
export async function conBaseDesechable(nombre, verificar) {
  const base = `${nombre}_${randomUUID().replaceAll('-', '')}`;
  const temporal = await mkdtemp(join(tmpdir(), `urbanpulse-${nombre}-`));
  const migraciones = join(temporal, 'migraciones');
  const entornoVacio = join(temporal, 'compose.env');

  async function compose(...argumentos) {
    const { stdout } = await ejecutar('docker', [
      'compose',
      '--file',
      join(backend, 'test/auditoria/postgres/compose.yml'),
      '--project-name',
      `urbanpulse-${nombre}-verificacion`,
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
    // Aplica las migraciones que la verificación haya copiado en su carpeta temporal.
    const migrar = () =>
      ejecutar(
        process.execPath,
        [
          join(backend, 'node_modules/prisma/build/index.js'),
          'migrate',
          'deploy',
          '--config',
          configuracion,
        ],
        { cwd: backend, env: { ...process.env, DATABASE_URL: url } },
      );
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    await verificar({ prisma, url, migraciones, migrar });
    console.log(`Base de evidencias conservada: ${base}.`);
  } finally {
    await prisma?.$disconnect();
    // Retira solo los contenedores de este proyecto aislado; conserva el volumen.
    await compose('down').finally(() =>
      rm(temporal, { recursive: true, force: true }),
    );
  }
}
