import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const proyecto = 'urbanpulse-audit-verificacion';
// Estas credenciales son exclusivamente de la base aislada de verificación.
const environment = {
  ...process.env,
  DB_NAME: 'no_utilizada',
  DB_USER: 'no_utilizado',
  DB_PASSWORD: 'no_utilizada',
  AUDIT_DB_NAME: 'audit_check',
  AUDIT_DB_USER: 'audit_check',
  AUDIT_DB_PASSWORD: 'audit_check_password',
  AUDIT_DATABASE_URL:
    'postgresql://audit_check:audit_check_password@audit-db:5432/audit_check',
  AUDIT_PORT: '43190',
  AUDIT_DB_PORT: '54330',
  RABBITMQ_USER: 'audit_check',
  RABBITMQ_PASSWORD: 'broker_check_password',
  RABBITMQ_PORT: '56730',
  RABBITMQ_MANAGEMENT_PORT: '15673',
};

function docker(args, { input = '', capturar = false } = {}) {
  return new Promise((resolveValue, rejectValue) => {
    const proceso = spawn('docker', args, {
      cwd: raiz,
      env: environment,
      windowsHide: true,
      stdio: ['pipe', capturar ? 'pipe' : 'inherit', 'inherit'],
    });
    let output = '';
    if (capturar)
      proceso.stdout.setEncoding('utf8').on('data', (dato) => {
        output += dato;
      });
    proceso.on('error', rejectValue);
    proceso.on('close', (codigo) => {
      if (codigo === 0) resolveValue(output);
      else rejectValue(new Error(`Docker terminó con código ${codigo}.`));
    });
    proceso.stdin.on('error', () => {});
    proceso.stdin.end(input);
  });
}

async function verificar() {
  // Fallar antes de crear recursos si el motor no está disponible o autorizado.
  await docker(['info', '--format', '{{.ServerVersion}}'], { capturar: true });
  const temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-audit-'));
  const archivoEntorno = join(temporal, 'compose.env');
  await writeFile(archivoEntorno, '', 'utf8');
  const base = [
    'compose',
    '--file',
    join(raiz, 'docker-compose.yml'),
    '--project-name',
    proyecto,
    '--env-file',
    archivoEntorno,
    '--profile',
    'audit',
  ];
  const compose = (args, options) => docker([...base, ...args], options);
  const sql = (input) =>
    compose(
      [
        'exec',
        '-T',
        'audit-db',
        'psql',
        '-X',
        '-A',
        '-t',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        'audit_check',
        '-d',
        'audit_check',
      ],
      { input, capturar: true },
    );
  const comprobarHttp = (preparacion) =>
    compose([
      'exec',
      '-T',
      'audit-service',
      'node',
      '--input-type=module',
      '-e',
      `for (const [ruta, esperado] of [['health',200],['health/ready',${preparacion}]]) {
      const respuesta = await fetch('http://127.0.0.1:3001/' + ruta, {signal: AbortSignal.timeout(4000)});
      if (respuesta.status !== esperado) throw new Error(ruta + ': HTTP ' + respuesta.status);
      if (esperado === 200 && (await respuesta.json()).status !== 'ok') throw new Error('Respuesta inesperada');
    }`,
    ]);

  try {
    await compose(['config', '--quiet']);
    await compose([
      'up',
      '-d',
      '--build',
      '--wait',
      '--wait-timeout',
      '300',
      'audit-service',
    ]);
    await comprobarHttp(200);
    await compose(['run', '--rm', '-T', '--no-deps', 'audit-migrate']);
    assert.equal(
      (
        await sql(
          'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL;',
        )
      ).trim(),
      '1',
    );

    const event = randomUUID();
    const incidencia = randomUUID();
    const duplicadoVersion = randomUUID();
    const columnas =
      'schema_version,incident_id,incident_version,action,actor_type,actor_id,actor_role,occurred_at,correlation_id,reason_text,reason_truncated,changes';
    await sql(`
      INSERT INTO audit_events(event_id,${columnas}) VALUES (
        '${event}',1,'${incidencia}',1,'incident.priority_changed','service','backend.priority',NULL,
        CURRENT_TIMESTAMP,'${randomUUID()}','Verificación de infraestructura',false,
        '{"priority":{"before":"low","after":"high"}}'::jsonb
      );
      DO $verificar$
      BEGIN
        BEGIN
          INSERT INTO audit_events SELECT * FROM audit_events WHERE event_id='${event}';
          RAISE EXCEPTION 'Debe rechazar un evento repetido';
        EXCEPTION WHEN unique_violation THEN NULL; END;
        BEGIN
          INSERT INTO audit_events(event_id,${columnas})
            SELECT '${duplicadoVersion}',${columnas} FROM audit_events WHERE event_id='${event}';
          RAISE EXCEPTION 'Debe rechazar una versión repetida';
        EXCEPTION WHEN unique_violation THEN NULL; END;
        BEGIN
          UPDATE audit_events SET reason_text='Cambio no permitido' WHERE event_id='${event}';
          RAISE EXCEPTION 'Debe impedir UPDATE';
        EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
        BEGIN
          DELETE FROM audit_events WHERE event_id='${event}';
          RAISE EXCEPTION 'Debe impedir DELETE';
        EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
        BEGIN
          TRUNCATE audit_events;
          RAISE EXCEPTION 'Debe impedir TRUNCATE';
        EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
        IF EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='audit_events'::regclass AND contype='f') THEN
          RAISE EXCEPTION 'No debe depender de tablas externas';
        END IF;
      END;
      $verificar$;
    `);
    console.log(
      'Migración inicial/repetida, persistencia, duplicados y solo adición: correctos.',
    );

    await compose(['stop', 'audit-db']);
    await comprobarHttp(503);
    await compose(['up', '-d', '--wait', '--wait-timeout', '120', 'audit-db']);
    // El pool debe recuperar la conexión tras el reinicio, sin reiniciar la API.
    await compose([
      'exec',
      '-T',
      'audit-service',
      'node',
      '--input-type=module',
      '-e',
      `
      let preparada = false;
      for (let intento=0; intento<20; intento++) {
        const respuesta = await fetch('http://127.0.0.1:3001/health/ready', {signal: AbortSignal.timeout(4000)});
        if (respuesta.ok) { preparada=true; break; }
        await new Promise(resolver => setTimeout(resolver,250));
      }
      if (!preparada) throw new Error('La base no se recuperó');
    `,
    ]);
    await comprobarHttp(200);
    const conservado = await sql(
      `SELECT count(*) FROM audit_events WHERE event_id='${event}' AND received_at IS NOT NULL AND jsonb_typeof(changes)='object';`,
    );
    assert.equal(conservado.trim(), '1');
    console.log('Caída, recuperación y conservación del evento: correctas.');

    const vhosts = await compose(
      ['exec', '-T', 'rabbitmq', 'rabbitmqctl', '-q', 'list_vhosts'],
      { capturar: true },
    );
    if (!vhosts.split(/\r?\n/).includes('audit_verification')) {
      await compose([
        'exec',
        '-T',
        'rabbitmq',
        'rabbitmqctl',
        'add_vhost',
        'audit_verification',
      ]);
    }
    await compose(['restart', 'rabbitmq']);
    await compose(['up', '-d', '--wait', '--wait-timeout', '180', 'rabbitmq']);
    const recuperados = await compose(
      ['exec', '-T', 'rabbitmq', 'rabbitmqctl', '-q', 'list_vhosts'],
      { capturar: true },
    );
    assert.ok(recuperados.split(/\r?\n/).includes('audit_verification'));
    console.log('Persistencia del broker tras reinicio: correcta.');
  } finally {
    try {
      // Solo retira contenedores/red del proyecto de prueba; conserva los volúmenes.
      await compose(['down']);
    } finally {
      await unlink(archivoEntorno);
      await rmdir(temporal);
    }
  }
}

verificar().catch((error) => {
  console.error('Verificación incompleta:', error.message);
  process.exitCode = 1;
});
