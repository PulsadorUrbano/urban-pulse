import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { OutboxAuditoriaService } from '../dist/auditoria/services/outbox-auditoria.service.js';
import { IncidentsService } from '../dist/incidents/incidents.service.js';
import { FotosIncidenciaService } from '../dist/incidents/services/fotos-incidencia.service.js';

const backend = fileURLToPath(new URL('../', import.meta.url));
const proyecto = 'urbanpulse-outbox-verificacion';
const migracionOutbox = '20261208010000_crear_outbox_auditoria';
const migracionPublicador = '20261209000000_publicador_outbox_auditoria';
const basePruebas = `outbox_${randomUUID().replaceAll('-', '')}`;

function ejecutar(
  programa,
  argumentos,
  { entrada = '', entorno = process.env, capturar = false } = {},
) {
  return new Promise((resolver, rechazar) => {
    const proceso = spawn(programa, argumentos, {
      cwd: backend,
      env: entorno,
      windowsHide: true,
      stdio: ['pipe', capturar ? 'pipe' : 'inherit', 'inherit'],
    });
    let salida = '';
    if (capturar)
      proceso.stdout.setEncoding('utf8').on('data', (dato) => {
        salida += dato;
      });
    proceso.on('error', rechazar);
    proceso.on('close', (codigo) =>
      codigo === 0
        ? resolver(salida)
        : rechazar(new Error(`${programa} terminó con código ${codigo}.`)),
    );
    proceso.stdin.on('error', () => {});
    proceso.stdin.end(entrada);
  });
}

async function verificar() {
  await ejecutar('docker', ['info', '--format', '{{.ServerVersion}}'], {
    capturar: true,
  });
  const temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-outbox-'));
  const archivoEntorno = join(temporal, 'compose.env');
  await writeFile(archivoEntorno, '');
  const argumentosCompose = [
    'compose',
    '--file',
    join(backend, 'test/auditoria/postgres/compose.yml'),
    '--project-name',
    proyecto,
    '--env-file',
    archivoEntorno,
  ];
  const compose = (argumentos, opciones) =>
    ejecutar('docker', [...argumentosCompose, ...argumentos], opciones);
  const sql = (entrada) =>
    compose(
      [
        'exec',
        '-T',
        'postgres',
        'psql',
        '-X',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        'outbox_check',
        '-d',
        basePruebas,
      ],
      { entrada, capturar: true },
    );
  let prisma;
  try {
    await compose(['config', '--quiet']);
    await compose(['up', '-d', '--wait', '--wait-timeout', '90', 'postgres']);
    await compose(
      [
        'exec',
        '-T',
        'postgres',
        'psql',
        '-X',
        '-v',
        'ON_ERROR_STOP=1',
        '-U',
        'outbox_check',
        '-d',
        'outbox_check',
        '-c',
        `CREATE DATABASE "${basePruebas}";`,
      ],
      { capturar: true },
    );
    const puerto = (
      await compose(['port', 'postgres', '5432'], { capturar: true })
    )
      .trim()
      .match(/^127\.0\.0\.1:(\d+)$/)?.[1];
    assert.ok(puerto, 'Puerto local de PostgreSQL no reconocido');
    const url = `postgresql://outbox_check:outbox_check_password@127.0.0.1:${puerto}/${basePruebas}`;
    const entorno = {
      ...process.env,
      DATABASE_URL: url,
      DEV_MODE: 'false',
      NODE_ENV: 'test',
    };
    const carpetaMigraciones = join(temporal, 'migraciones');
    await cp(join(backend, 'prisma/migrations'), carpetaMigraciones, {
      recursive: true,
    });
    for (const nombre of [migracionOutbox, migracionPublicador]) {
      const objetivo = resolve(carpetaMigraciones, nombre);
      assert.ok(objetivo.startsWith(resolve(temporal) + sep));
      await rm(objetivo, { recursive: true });
    }
    const archivoConfig = join(temporal, 'prisma.config.mjs');
    await writeFile(
      archivoConfig,
      `export default ${JSON.stringify({
        schema: join(backend, 'prisma/schema.prisma'),
        migrations: { path: carpetaMigraciones },
        datasource: { url },
      })};`,
    );
    const migrar = () =>
      ejecutar(
        process.execPath,
        [
          join(backend, 'node_modules/prisma/build/index.js'),
          'migrate',
          'deploy',
          '--config',
          archivoConfig,
        ],
        { entorno },
      );
    await migrar();
    // Introducir datos antes de aplicar la migración nueva para probar su conservación.
    const ciudadanoId = randomUUID(),
      adminId = randomUUID(),
      antiguaId = randomUUID();
    await sql(`BEGIN; INSERT INTO users (id, username, email, password, role, created_at) VALUES
      ('${ciudadanoId}', 'ciudadano_prueba', 'ciudadano@example.invalid', 'no_utilizada', 'civic', now()),
      ('${adminId}', 'admin_prueba', 'admin@example.invalid', 'no_utilizada', 'admin', now());
      INSERT INTO citizens(user_id, created_at) VALUES ('${ciudadanoId}', now());
      INSERT INTO "Incident"(id, title, "civicId", status, priority, "createdAt")
        VALUES ('${antiguaId}', 'Incidencia anterior', '${ciudadanoId}', 'reported', 'low', now());
      INSERT INTO "IncidentLocation"("incidentId", latitude, longitude, "createdAt") VALUES ('${antiguaId}', 0, 0, now());
      INSERT INTO status_changes(id, incident_id, user_id, new_status, cause, created_at)
        VALUES ('${randomUUID()}', '${antiguaId}', '${ciudadanoId}', 'reported', 'Registro anterior', now()); COMMIT;`);
    await cp(
      join(backend, 'prisma/migrations', migracionOutbox),
      join(carpetaMigraciones, migracionOutbox),
      { recursive: true },
    );
    await cp(
      join(backend, 'prisma/migrations', migracionPublicador),
      join(carpetaMigraciones, migracionPublicador),
      { recursive: true },
    );
    await migrar();
    await migrar();

    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    const auditoria = new OutboxAuditoriaService();
    // Sin dirección: la verificación no debe llamar al proveedor real.
    const geocodificador = { resolver: async () => null };
    const servicio = new IncidentsService(prisma, geocodificador, auditoria);
    const ciudadano = { id: ciudadanoId, role: 'civic', ciudadanoId };
    const operador = { id: adminId, role: 'admin', ciudadanoId: null };
    const eliminadasS3 = [];
    const almacenamiento = {
      comprobarConfiguracion() {},
      async subir() {},
      async borrar(clave) {
        eliminadasS3.push(clave);
      },
      async firmarLectura() {
        return 'https://prueba.invalid/foto';
      },
    };
    const fotos = new FotosIncidenciaService(prisma, almacenamiento, auditoria);
    const foto = {
      contenido: Buffer.from([0xff, 0xd8, 0xff]),
      mimeType: 'image/jpeg',
      extension: 'jpg',
    };
    assert.equal(
      (await prisma.incident.findUniqueOrThrow({ where: { id: antiguaId } }))
        .versionAuditoria,
      0n,
    );
    assert.equal(
      await prisma.cambioEstado.count({ where: { incidenciaId: antiguaId } }),
      1,
    );
    assert.equal(await prisma.eventoOutboxAuditoria.count(), 0);
    await servicio.cambiarEstado(
      antiguaId,
      { status: 'validated', cause: 'Validación actual' },
      operador,
    );
    assert.equal(
      (
        await prisma.eventoOutboxAuditoria.findFirstOrThrow({
          where: { incidenciaId: antiguaId },
        })
      ).versionIncidencia,
      1n,
    );
    console.log(
      'Migración aditiva, reaplicación e historial previo: correcto.',
    );

    const nueva = await servicio.create(
      {
        title: 'Incidencia de prueba',
        civicId: ciudadanoId,
        latitude: 0,
        longitude: 0,
      },
      ciudadano,
    );
    await servicio.cambiarEstado(
      nueva.id,
      { status: 'validated', cause: 'Validación' },
      operador,
    );
    const departamento = await prisma.department.create({
      data: { name: `Departamento ${randomUUID()}` },
    });
    const equipo = await prisma.team.create({
      data: { name: 'Equipo prueba', departmentId: departamento.id },
    });
    // Varias operaciones compiten por la misma fila. El orden de llegada es deliberadamente libre.
    const decisiones = await Promise.allSettled([
      ...Array.from({ length: 4 }, (_, indice) =>
        servicio.cambiarPrioridad(
          nueva.id,
          { priority: indice % 2 ? 'high' : 'medium', cause: 'Concurrente' },
          operador,
        ),
      ),
      fotos.subir(nueva.id, ciudadano, [foto], randomUUID()),
      fotos.subir(nueva.id, ciudadano, [foto], randomUUID()),
      servicio.asignar(
        nueva.id,
        { departmentId: departamento.id, teamId: equipo.id },
        operador,
      ),
      servicio.cambiarEstado(
        nueva.id,
        { status: 'rejected', cause: 'Transición incompatible' },
        operador,
      ),
    ]);
    for (const resultado of decisiones) {
      if (resultado.status === 'rejected')
        assert.equal(
          resultado.reason.getStatus?.(),
          409,
          'Solo se admiten rechazos de negocio por concurrencia',
        );
    }
    const confirmadas = decisiones.filter(
      (resultado) => resultado.status === 'fulfilled',
    ).length;
    const eventos = await prisma.eventoOutboxAuditoria.findMany({
      where: { incidenciaId: nueva.id },
      orderBy: { versionIncidencia: 'asc' },
    });
    assert.equal(eventos.length, 2 + confirmadas);
    assert.deepEqual(
      eventos.map((evento) => Number(evento.versionIncidencia)),
      Array.from({ length: eventos.length }, (_, indice) => indice + 1),
    );
    let prioridad = 'low',
      estado = 'reported',
      imagenes = [];
    for (const fila of eventos) {
      const evento = fila.evento;
      assert.equal(evento.eventId, fila.id);
      assert.equal(evento.incidentVersion, Number(fila.versionIncidencia));
      assert.equal(fila.fechaPublicacion, null);
      if (evento.changes.priority) {
        assert.equal(
          evento.changes.priority.before,
          evento.action === 'incident.created' ? null : prioridad,
        );
        prioridad = evento.changes.priority.after;
      }
      if (evento.changes.status) {
        assert.equal(
          evento.changes.status.before,
          evento.action === 'incident.created' ? null : estado,
        );
        estado = evento.changes.status.after;
      }
      if (evento.changes.imageIds) {
        assert.deepEqual(evento.changes.imageIds.before, imagenes);
        imagenes = evento.changes.imageIds.after;
      }
    }
    const final = await prisma.incident.findUniqueOrThrow({
      where: { id: nueva.id },
    });
    assert.equal(final.versionAuditoria, BigInt(eventos.length));
    assert.equal(final.priority, prioridad);
    assert.equal(final.status, estado);
    assert.deepEqual(
      (await prisma.incidentImage.findMany({ where: { incidentId: nueva.id } }))
        .map((fila) => fila.id)
        .sort(),
      imagenes,
    );
    console.log(
      'Concurrencia entre tipos de operación, versiones y valores anteriores: correcto.',
    );

    const clave = randomUUID();
    await Promise.all([
      fotos.subir(antiguaId, ciudadano, [foto], clave),
      fotos.subir(antiguaId, ciudadano, [foto], clave),
    ]);
    assert.equal(
      await prisma.incidentImage.count({ where: { incidentId: antiguaId } }),
      1,
    );
    assert.equal(
      await prisma.eventoOutboxAuditoria.count({
        where: { incidenciaId: antiguaId },
      }),
      2,
    );
    console.log('Idempotencia de dos tandas concurrentes: correcto.');

    const paraEstado = await servicio.create(
      {
        title: 'Prueba de estado',
        civicId: ciudadanoId,
        latitude: 0,
        longitude: 0,
      },
      ciudadano,
    );
    const instantanea = async () => ({
      antigua: await prisma.incident.findUniqueOrThrow({
        where: { id: antiguaId },
      }),
      nueva: await prisma.incident.findUniqueOrThrow({
        where: { id: nueva.id },
      }),
      paraEstado: await prisma.incident.findUniqueOrThrow({
        where: { id: paraEstado.id },
      }),
      incidencias: await prisma.incident.count(),
      ubicaciones: await prisma.incidentLocation.count(),
      eventos: await prisma.eventoOutboxAuditoria.count(),
      estados: await prisma.cambioEstado.count(),
      prioridades: await prisma.cambioPrioridad.count(),
      asignaciones: await prisma.cambioAsignacion.count(),
      imagenes: await prisma.incidentImage.count(),
    });
    const anterior = await instantanea();
    await sql(`CREATE FUNCTION rechazar_evento_prueba() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Fallo inyectado de outbox'; END $$;
      CREATE TRIGGER fallo_outbox BEFORE INSERT ON audit_outbox FOR EACH ROW EXECUTE FUNCTION rechazar_evento_prueba();`);
    try {
      const rechazarPersistencia = (operacion) =>
        assert.rejects(operacion, (error) => error.getStatus?.() === 503);
      await rechazarPersistencia(
        servicio.create(
          {
            title: 'Debe revertirse',
            civicId: ciudadanoId,
            latitude: 0,
            longitude: 0,
          },
          ciudadano,
        ),
      );
      await rechazarPersistencia(
        servicio.cambiarPrioridad(
          antiguaId,
          { priority: 'high', cause: 'Debe revertirse' },
          operador,
        ),
      );
      await rechazarPersistencia(
        servicio.cambiarPrioridadAutomatica(antiguaId, {
          priority: 'high',
          cause: 'Automática fallida',
        }),
      );
      await rechazarPersistencia(
        servicio.cambiarEstado(
          paraEstado.id,
          { status: 'validated', cause: 'Estado fallido' },
          operador,
        ),
      );
      await assert.rejects(
        servicio.cambiarEstado(
          antiguaId,
          { status: 'assigned', cause: 'Transición no admitida' },
          operador,
        ),
        (error) => error.getStatus?.() === 409,
      );
      await assert.rejects(
        servicio.create(
          {
            title: 'Actor no permitido',
            civicId: ciudadanoId,
            latitude: 0,
            longitude: 0,
          },
          operador,
        ),
        (error) => error.getStatus?.() === 403,
      );
      await rechazarPersistencia(
        servicio.asignar(
          antiguaId,
          { departmentId: departamento.id, teamId: equipo.id },
          operador,
        ),
      );
      await rechazarPersistencia(fotos.subir(antiguaId, ciudadano, [foto]));
      assert.deepEqual(await instantanea(), anterior);
    } finally {
      await sql(
        'DROP TRIGGER fallo_outbox ON audit_outbox; DROP FUNCTION rechazar_evento_prueba();',
      );
    }
    assert.ok(
      eliminadasS3.length > 0,
      'Se deben limpiar objetos provisionales tras rollback o tanda repetida',
    );
    console.log(
      'Fallo real de inserción outbox: negocio, historiales, fotos y versiones revertidos.',
    );

    // Un fallo de inserción no ha consumido la siguiente versión confirmada.
    await servicio.cambiarPrioridadAutomatica(antiguaId, {
      priority: 'high',
      cause: 'Automática confirmada',
    });
    assert.equal(
      (await prisma.incident.findUniqueOrThrow({ where: { id: antiguaId } }))
        .versionAuditoria,
      anterior.antigua.versionAuditoria + 1n,
    );
    const original = await prisma.eventoOutboxAuditoria.findFirstOrThrow({
      where: { incidenciaId: antiguaId },
    });
    const { fechaPublicacion: _publicacion, ...copia } = original;
    await assert.rejects(prisma.eventoOutboxAuditoria.create({ data: copia }));
    const otroId = randomUUID();
    await assert.rejects(
      prisma.eventoOutboxAuditoria.create({
        data: {
          ...copia,
          id: otroId,
          evento: { ...copia.evento, eventId: otroId },
        },
      }),
    );
    const idNulo = randomUUID();
    await assert.rejects(
      prisma.eventoOutboxAuditoria.create({
        data: {
          ...copia,
          id: idNulo,
          versionIncidencia: 99n,
          evento: { ...copia.evento, eventId: null, incidentVersion: 99 },
        },
      }),
    );
    console.log(
      'Unicidad de evento/versión y rechazo de identidad JSON nula: correcto.',
    );
    assert.equal(
      await prisma.eventoOutboxAuditoria.count({
        where: { fechaPublicacion: { not: null } },
      }),
      0,
    );
    assert.equal(
      await prisma.$queryRaw`SELECT 1`.then((filas) => filas.length),
      1,
    );
    console.log(
      'Verificación PostgreSQL de outbox completada; sin RabbitMQ, audit-service ni AWS real.',
    );
    console.log(`Base de evidencias conservada: ${basePruebas}.`);
  } finally {
    await prisma?.$disconnect();
    // Retirar solo contenedores/red del proyecto aislado. No borrar ningún volumen.
    try {
      await compose(['down']);
    } finally {
      const objetivo = resolve(temporal);
      assert.ok(
        objetivo.startsWith(resolve(tmpdir()) + sep) &&
          objetivo !== resolve(tmpdir()),
      );
      await rm(objetivo, { recursive: true, force: true });
    }
  }
}

verificar().catch((error) => {
  console.error(
    error instanceof Error ? error.message : 'Fallo al verificar outbox',
  );
  process.exitCode = 1;
});
