import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pausa } from 'node:timers/promises';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PrismaPg } from '@prisma/adapter-pg';
import { connect } from 'amqplib';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { AuditoriaModule } from '../dist/auditoria/auditoria.module.js';
import { ConexionRabbitmqService } from '../dist/auditoria/services/conexion-rabbitmq.service.js';
import { PublicadorOutboxService } from '../dist/auditoria/services/publicador-outbox.service.js';
import { OutboxAuditoriaService } from '../dist/auditoria/services/outbox-auditoria.service.js';
import {
  ErrorPublicacion,
  EXCHANGE_AUDITORIA,
  COLA_AUDITORIA,
  CLAVE_AUDITORIA,
} from '../dist/auditoria/configuracion/publicador-auditoria.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { IncidentsService } from '../dist/incidents/incidents.service.js';

const backend = fileURLToPath(new URL('../', import.meta.url));
const sufijo = randomUUID().replaceAll('-', '');
const proyecto = `urbanpulse-publicador-${sufijo.slice(0, 10)}`;
const basePruebas = `publicador_${sufijo}`;
const migracionNueva = '20261209000000_publicador_outbox_auditoria';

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
    proceso.stdin.on('error', () => undefined);
    proceso.stdin.end(entrada);
  });
}

function eventoPrueba() {
  return {
    schemaVersion: 1,
    eventId: randomUUID(),
    incidentId: randomUUID(),
    incidentVersion: 1,
    action: 'incident.priority_changed',
    actor: { type: 'service', id: 'backend.priority' },
    occurredAt: '2026-12-09T10:00:00.000Z',
    correlationId: randomUUID(),
    reason: { text: 'Verificación aislada', truncated: false },
    changes: { priority: { before: 'low', after: 'high' } },
  };
}

async function verificar() {
  await ejecutar('docker', ['info', '--format', '{{.ServerVersion}}'], {
    capturar: true,
  });
  const temporal = await mkdtemp(join(tmpdir(), 'urbanpulse-publicador-'));
  const archivoEntorno = join(temporal, 'compose.env');
  await writeFile(archivoEntorno, '');
  const argumentosCompose = [
    'compose',
    '--file',
    join(backend, 'test/auditoria/publicador/compose.yml'),
    '--project-name',
    proyecto,
    '--env-file',
    archivoEntorno,
  ];
  const compose = (argumentos, opciones) =>
    ejecutar('docker', [...argumentosCompose, ...argumentos], opciones);
  const trabajadores = [];
  let prisma;
  let administracion;
  let canal;
  let aplicacion;
  try {
    console.log(`Proyecto aislado: ${proyecto}. Base nueva: ${basePruebas}.`);
    await compose(['config', '--quiet']);
    await compose(['up', '-d', '--wait', '--wait-timeout', '180']);
    const puerto = async (servicio, interno) => {
      const resultado = (
        await compose(['port', servicio, interno], { capturar: true })
      )
        .trim()
        .match(/^127\.0\.0\.1:(\d+)$/)?.[1];
      assert.ok(resultado, `Puerto de ${servicio} no reconocido`);
      return resultado;
    };
    const puertoPg = await puerto('postgres', '5432');
    const puertoRabbit = await puerto('rabbitmq', '5672');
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
        'publicador_check',
        '-d',
        'publicador_check',
        '-c',
        `CREATE DATABASE "${basePruebas}";`,
      ],
      { capturar: true },
    );
    const url = `postgresql://publicador_check:publicador_check_password@127.0.0.1:${puertoPg}/${basePruebas}`;
    let urlRabbit = `amqp://publicador_check:publicador_check_password@127.0.0.1:${puertoRabbit}/audit`;
    const configuracion = new ConfigService({
      AUDIT_PUBLISHER_ENABLED: 'true',
      AUDIT_RABBITMQ_URL: urlRabbit,
    });
    const entorno = {
      ...process.env,
      DATABASE_URL: url,
      DB_SYNC: '',
      NODE_ENV: 'test',
      DEV_MODE: 'false',
    };
    const carpetaMigraciones = join(temporal, 'migraciones');
    await cp(join(backend, 'prisma/migrations'), carpetaMigraciones, {
      recursive: true,
    });
    const retirar = resolve(carpetaMigraciones, migracionNueva);
    assert.ok(
      retirar.startsWith(resolve(temporal) + sep),
      'Migraciones temporales fuera del directorio de prueba',
    );
    await rm(retirar, { recursive: true });
    const archivoConfig = join(temporal, 'prisma.config.mjs');
    await writeFile(
      archivoConfig,
      `export default ${JSON.stringify({ schema: join(backend, 'prisma/schema.prisma'), migrations: { path: carpetaMigraciones }, datasource: { url } })};`,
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
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    const anterior = eventoPrueba();
    const originales = new Map([[anterior.eventId, structuredClone(anterior)]]);
    const entregas = new Map();
    let repeticiones = 0;
    // SQL anterior a la migración: no requiere aún los campos nuevos del cliente.
    await prisma.$executeRaw`INSERT INTO "audit_outbox" ("id", "incidenciaId", "versionIncidencia", "evento", "fechaCreacion")
      VALUES (${anterior.eventId}::uuid, ${anterior.incidentId}::uuid, 1, ${JSON.stringify(anterior)}::jsonb, ${new Date(anterior.occurredAt)})`;
    await cp(join(backend, 'prisma/migrations', migracionNueva), retirar, {
      recursive: true,
    });
    await migrar();
    await migrar();
    const fila = (id) =>
      prisma.eventoOutboxAuditoria.findUniqueOrThrow({ where: { id } });
    const relojSql = async () => {
      const [reloj] = await prisma.$queryRaw`SELECT clock_timestamp() AS ahora`;
      return reloj.ahora.getTime();
    };
    const previa = await fila(anterior.eventId);
    assert.deepEqual(previa.evento, anterior);
    assert.equal(previa.fechaPublicacion, null);
    assert.equal(previa.intentosPublicacion, 0);
    assert.equal(previa.tokenPublicacion, null);
    assert.equal(previa.reservaPublicacionHasta, null);
    console.log(
      'Migración aditiva y reaplicación con pendiente previo: correcto.',
    );

    const trabajador = (Clase = ConexionRabbitmqService) => {
      const transporte = new Clase(configuracion);
      const publicador = new PublicadorOutboxService(prisma, transporte);
      trabajadores.push(publicador);
      return { transporte, publicador };
    };
    const guardar = async (evento = eventoPrueba()) => {
      await prisma.eventoOutboxAuditoria.create({
        data: {
          id: evento.eventId,
          incidenciaId: evento.incidentId,
          versionIncidencia: BigInt(evento.incidentVersion),
          evento,
          fechaCreacion: new Date(evento.occurredAt),
          // La elegibilidad inicial de estas fixtures es explícita e independiente
          // de redondeos y diferencias entre el reloj del cliente y PostgreSQL.
          proximoIntentoPublicacion: new Date(0),
        },
      });
      originales.set(evento.eventId, structuredClone(evento));
      return evento;
    };
    const conectarAdministracion = async () => {
      // Docker puede reasignar un puerto dinámico al reiniciar el contenedor.
      const actual = await puerto('rabbitmq', '5672');
      urlRabbit = `amqp://publicador_check:publicador_check_password@127.0.0.1:${actual}/audit`;
      configuracion.set('AUDIT_RABBITMQ_URL', urlRabbit);
      for (let intento = 0; ; intento++) {
        try {
          administracion = await connect(urlRabbit, { timeout: 2000 });
          break;
        } catch (error) {
          if (intento >= 9) throw error;
          await pausa(500);
        }
      }
      administracion.on('error', () => undefined);
      canal = await administracion.createChannel();
      canal.on('error', () => undefined);
    };
    const validarMensaje = (mensaje) => {
      const original = originales.get(mensaje.properties.messageId);
      assert.ok(original, 'Se recibió un UUID ajeno a esta verificación');
      assert.deepEqual(JSON.parse(mensaje.content.toString('utf8')), original);
      assert.equal(mensaje.properties.messageId, original.eventId);
      assert.equal(mensaje.properties.correlationId, original.correlationId);
      assert.equal(mensaje.properties.deliveryMode, 2);
      assert.equal(mensaje.properties.contentType, 'application/json');
      const anteriores = entregas.get(original.eventId) ?? 0;
      if (anteriores > 0) repeticiones++;
      entregas.set(original.eventId, anteriores + 1);
      return original;
    };
    const recibir = async (evento) => {
      for (let lectura = 0; lectura < 1000; lectura++) {
        const mensaje = await canal.get(COLA_AUDITORIA, { noAck: false });
        assert.ok(mensaje, `No se recibió ${evento.eventId}`);
        const original = validarMensaje(mensaje);
        if (original.eventId !== evento.eventId) {
          assert.ok(
            (await fila(original.eventId)).fechaPublicacion,
            'Se adelantó otro pendiente sin resolver',
          );
        }
        canal.ack(mensaje);
        if (original.eventId === evento.eventId) return mensaje.content;
      }
      assert.fail('Demasiadas reentregas para la verificación aislada');
    };
    const vaciarRepetidos = async (excluirId) => {
      for (let lectura = 0; lectura < 1000; lectura++) {
        const mensaje = await canal.get(COLA_AUDITORIA, { noAck: false });
        if (!mensaje) return;
        const original = validarMensaje(mensaje);
        assert.notEqual(
          original.eventId,
          excluirId,
          'Un mensaje sin destino llegó a la cola',
        );
        assert.ok((await fila(original.eventId)).fechaPublicacion);
        canal.ack(mensaje);
      }
      assert.fail('Demasiadas reentregas para la verificación aislada');
    };
    const esperarElegible = async (id) => {
      const actual = await fila(id);
      const fecha = Math.max(
        actual.proximoIntentoPublicacion.getTime(),
        actual.reservaPublicacionHasta?.getTime() ?? 0,
      );
      const espera = Math.max(0, fecha - (await relojSql()) + 150);
      assert.ok(espera < 95000, 'Espera fuera de límites de prueba');
      // Esperas cortas permiten interrumpir el verificador desde la terminal.
      for (let restante = espera; restante > 0; restante -= 1000)
        await pausa(Math.min(restante, 1000));
    };
    const comprobarPublicado = async (evento) => {
      const actual = await fila(evento.eventId);
      assert.ok(actual.fechaPublicacion);
      assert.deepEqual(actual.evento, evento);
      assert.equal(actual.tokenPublicacion, null);
      assert.equal(actual.ultimoErrorPublicacion, null);
    };

    const inicial = trabajador();
    await inicial.publicador.procesarSiguiente();
    await comprobarPublicado(anterior);
    // El mensaje sigue sin consumidor al reiniciar el broker.
    await inicial.publicador.onModuleDestroy();
    await compose(['restart', 'rabbitmq']);
    await compose(['up', '-d', '--wait', '--wait-timeout', '180', 'rabbitmq']);
    await conectarAdministracion();
    await recibir(anterior);
    console.log(
      'Publicación confirmada y mensaje persistente tras reiniciar broker: correcto.',
    );

    const lote = await Promise.all(Array.from({ length: 8 }, () => guardar()));
    const a = trabajador(),
      b = trabajador();
    await Promise.all([a.transporte.preparar(), b.transporte.preparar()]);
    const [ra, rb] = await Promise.all([
      a.publicador.reservar(),
      b.publicador.reservar(),
    ]);
    assert.ok(ra && rb);
    assert.notEqual(ra.id, rb.id);
    await Promise.all([
      a.transporte.publicar(ra.evento),
      b.transporte.publicar(rb.evento),
    ]);
    assert.deepEqual(
      await Promise.all([
        a.publicador.confirmar(ra),
        b.publicador.confirmar(rb),
      ]),
      [true, true],
    );
    for (let i = 0; i < 3; i++)
      await Promise.all([
        a.publicador.procesarSiguiente(),
        b.publicador.procesarSiguiente(),
      ]);
    const recibidos = new Set();
    for (let i = 0; i < lote.length; i++) {
      const mensaje = await canal.get(COLA_AUDITORIA, { noAck: false });
      assert.ok(mensaje);
      validarMensaje(mensaje);
      const esperado = lote.find(
        (e) => e.eventId === mensaje.properties.messageId,
      );
      assert.ok(esperado);
      assert.deepEqual(JSON.parse(mensaje.content.toString()), esperado);
      assert.ok(!recibidos.has(esperado.eventId));
      recibidos.add(esperado.eventId);
      canal.ack(mensaje);
      await comprobarPublicado(esperado);
    }
    console.log(
      'Dos trabajadores, reservas distintas y contenido original de ocho eventos: correcto.',
    );

    const protegido = await guardar();
    const obsoleta = await a.publicador.reservar();
    assert.ok(
      obsoleta,
      'La fila de prueba debe ser elegible antes de simular un token obsoleto',
    );
    assert.equal(obsoleta.id, protegido.eventId);
    // Adelantar solo los tiempos de esta fila aislada para probar el fencing.
    await prisma.eventoOutboxAuditoria.update({
      where: { id: protegido.eventId },
      data: {
        reservaPublicacionHasta: new Date(0),
        proximoIntentoPublicacion: new Date(0),
      },
    });
    const vigente = await b.publicador.reservar();
    assert.ok(vigente, 'La reserva vencida de prueba debe poder recuperarse');
    assert.notEqual(obsoleta.tokenPublicacion, vigente.tokenPublicacion);
    assert.equal(await a.publicador.confirmar(obsoleta), false);
    assert.equal(
      (await fila(protegido.eventId)).tokenPublicacion,
      vigente.tokenPublicacion,
    );
    await b.transporte.publicar(vigente.evento);
    assert.equal(await b.publicador.confirmar(vigente), true);
    await recibir(protegido);
    console.log(
      'Token obsoleto no marca ni altera la reserva nueva: correcto (reloj de fila adelantado solo en esta prueba).',
    );

    const sinDestino = await guardar();
    const ruta = trabajador();
    for (let intento = 1; intento <= 2; intento++) {
      await ruta.transporte.preparar();
      await canal.unbindQueue(
        COLA_AUDITORIA,
        EXCHANGE_AUDITORIA,
        CLAVE_AUDITORIA,
      );
      const antesDePublicar = await relojSql();
      await ruta.publicador.procesarSiguiente();
      const pendiente = await fila(sinDestino.eventId);
      assert.equal(pendiente.fechaPublicacion, null);
      assert.equal(pendiente.ultimoErrorPublicacion, 'SIN_DESTINO');
      assert.equal(pendiente.intentosPublicacion, intento);
      assert.equal(pendiente.tokenPublicacion, null);
      assert.ok(
        pendiente.proximoIntentoPublicacion.getTime() >=
          antesDePublicar + (intento === 1 ? 950 : 1950),
      );
      await vaciarRepetidos(sinDestino.eventId);
      // Una instancia nueva respeta la próxima fecha persistida.
      const nuevo = trabajador();
      assert.equal(await nuevo.publicador.reservar(), null);
      await nuevo.publicador.onModuleDestroy();
      await esperarElegible(sinDestino.eventId);
    }
    await ruta.publicador.procesarSiguiente(); // Reconectar restaura el binding.
    await comprobarPublicado(sinDestino);
    await recibir(sinDestino);
    console.log(
      'Sin destino conserva pendiente, espera creciente persistida y recuperación de enrutamiento: correcto.',
    );

    // Arrancar el módulo Nest real con broker caído, sin telemetría ni HTTP e2e.
    await administracion.close();
    administracion = undefined;
    await compose(['stop', 'rabbitmq']);
    class AplicacionVerificacion {}
    Module({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [
            () => ({
              DATABASE_URL: url,
              DB_SYNC: '',
              AUDIT_PUBLISHER_ENABLED: 'true',
              AUDIT_RABBITMQ_URL: urlRabbit,
            }),
          ],
        }),
        AuditoriaModule,
      ],
    })(AplicacionVerificacion);
    const inicio = Date.now();
    aplicacion = await NestFactory.createApplicationContext(
      AplicacionVerificacion,
      { logger: false, abortOnError: false },
    );
    assert.ok(Date.now() - inicio < 5000, 'El arranque Nest esperó al broker');
    const ciudadanoId = randomUUID();
    await prisma.$executeRaw`INSERT INTO users (id, username, email, password, role, created_at)
      VALUES (${ciudadanoId}::uuid, 'publicador_ciudadano', 'publicador@example.invalid', 'no_utilizada', 'civic', now())`;
    await prisma.$executeRaw`INSERT INTO citizens(user_id, created_at) VALUES (${ciudadanoId}::uuid, now())`;
    const negocio = new IncidentsService(
      aplicacion.get(PrismaService),
      // Sin dirección: la verificación no debe llamar al proveedor real.
      { resolver: async () => null },
      aplicacion.get(OutboxAuditoriaService),
    );
    const incidencia = await negocio.create(
      {
        title: 'Prueba sin broker',
        civicId: ciudadanoId,
        latitude: 0,
        longitude: 0,
      },
      { id: ciudadanoId, role: 'civic', ciudadanoId },
    );
    const guardado = await prisma.eventoOutboxAuditoria.findFirstOrThrow({
      where: { incidenciaId: incidencia.id },
    });
    originales.set(guardado.id, structuredClone(guardado.evento));
    assert.equal(guardado.fechaPublicacion, null);
    assert.equal(
      (
        await prisma.incident.findUniqueOrThrow({
          where: { id: incidencia.id },
        })
      ).versionAuditoria,
      1n,
    );
    await aplicacion.close();
    aplicacion = undefined;
    await compose(['up', '-d', '--wait', '--wait-timeout', '180', 'rabbitmq']);
    await conectarAdministracion();
    const recuperado = trabajador();
    await recuperado.publicador.procesarSiguiente();
    await comprobarPublicado(guardado.evento);
    await recibir(guardado.evento);
    console.log(
      'Arranque Nest y escritura real de negocio/outbox con broker caído; recuperación: correcto.',
    );

    class ConfirmacionOculta extends ConexionRabbitmqService {
      async publicar(evento) {
        await super.publicar(evento);
        // El broker confirmó de verdad; ocultar ese resultado únicamente al trabajador.
        throw new ErrorPublicacion('CONFIRMACION_INCIERTA');
      }
    }
    const incierto = await guardar();
    const oculto = trabajador(ConfirmacionOculta);
    await oculto.publicador.procesarSiguiente();
    assert.equal((await fila(incierto.eventId)).fechaPublicacion, null);
    const primerCuerpo = await recibir(incierto);
    await oculto.publicador.onModuleDestroy();
    await esperarElegible(incierto.eventId);
    const reenvio = trabajador();
    await reenvio.publicador.procesarSiguiente();
    assert.deepEqual(await recibir(incierto), primerCuerpo);
    await comprobarPublicado(incierto);
    console.log(
      'Confirmación real ocultada al trabajador: pendiente y reentrega idéntica (simulación, no partición de red): correcto.',
    );

    class ConexionInterrumpida extends ConexionRabbitmqService {
      publicar(evento) {
        const envio = super.publicar(evento);
        // Preparar ya terminó: la continuación envía antes de cerrar el socket.
        queueMicrotask(() => this.onModuleDestroy());
        return envio;
      }
    }
    const cortado = await guardar();
    const interrumpido = trabajador(ConexionInterrumpida);
    await interrumpido.publicador.procesarSiguiente();
    assert.equal((await fila(cortado.eventId)).fechaPublicacion, null);
    // El envío pudo llegar o no antes del cierre: no afirmar recepción.
    const posible = await canal.get(COLA_AUDITORIA, { noAck: false });
    if (posible) {
      const original = validarMensaje(posible);
      if (original.eventId !== cortado.eventId)
        assert.ok((await fila(original.eventId)).fechaPublicacion);
      canal.ack(posible);
    }
    await esperarElegible(cortado.eventId);
    const trasCorte = trabajador();
    await trasCorte.publicador.procesarSiguiente();
    await recibir(cortado);
    await comprobarPublicado(cortado);
    await vaciarRepetidos();
    console.log(
      'Cierre real de conexión en vuelo conserva pendiente y recupera: correcto.',
    );

    const abandonado = await guardar();
    const antiguo = trabajador();
    await antiguo.transporte.preparar();
    const reservaAbandonada = await antiguo.publicador.reservar();
    assert.ok(
      reservaAbandonada,
      'La fila de prueba debe ser elegible antes de abandonar su reserva',
    );
    assert.equal(reservaAbandonada.id, abandonado.eventId);
    await antiguo.publicador.onModuleDestroy(); // No libera la fila, como una caída.
    const sustituto = trabajador();
    assert.equal(await sustituto.publicador.procesarSiguiente(), false);
    console.log(
      'Esperando caducidad real de reserva (aproximadamente 32 segundos)...',
    );
    await esperarElegible(abandonado.eventId);
    await sustituto.publicador.procesarSiguiente();
    assert.equal(
      await sustituto.publicador.confirmar(reservaAbandonada),
      false,
    );
    await recibir(abandonado);
    await comprobarPublicado(abandonado);
    console.log(
      'Pendiente recuperado por trabajador nuevo tras caducidad real: correcto.',
    );

    const falloSql = await guardar();
    await prisma.$executeRawUnsafe(`CREATE FUNCTION fallar_marcado_publicador() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW."id" = '${falloSql.eventId}'::uuid AND NEW."fechaPublicacion" IS NOT NULL
      THEN RAISE EXCEPTION 'Fallo de marcado inyectado'; END IF; RETURN NEW; END $$`);
    await prisma.$executeRawUnsafe(
      'CREATE TRIGGER prueba_marcado BEFORE UPDATE ON "audit_outbox" FOR EACH ROW EXECUTE FUNCTION fallar_marcado_publicador()',
    );
    const marcado = trabajador();
    await assert.rejects(() => marcado.publicador.procesarSiguiente());
    assert.equal((await fila(falloSql.eventId)).fechaPublicacion, null);
    const cuerpoAntes = await recibir(falloSql);
    await marcado.publicador.onModuleDestroy();
    await prisma.$executeRawUnsafe(
      'DROP TRIGGER prueba_marcado ON "audit_outbox"',
    );
    await prisma.$executeRawUnsafe('DROP FUNCTION fallar_marcado_publicador()');
    // El caso anterior ya esperó caducidad real; aquí se adelanta solo la fila aislada.
    await prisma.eventoOutboxAuditoria.update({
      where: { id: falloSql.eventId },
      data: {
        reservaPublicacionHasta: new Date(0),
        proximoIntentoPublicacion: new Date(0),
      },
    });
    const trasSql = trabajador();
    await trasSql.publicador.procesarSiguiente();
    assert.deepEqual(await recibir(falloSql), cuerpoAntes);
    await comprobarPublicado(falloSql);
    console.log(
      'Fallo SQL después de aceptar RabbitMQ: pendiente y duplicado idéntico recuperado: correcto.',
    );

    const saturado = await guardar();
    await prisma.eventoOutboxAuditoria.update({
      where: { id: saturado.eventId },
      data: { intentosPublicacion: 2147483647 },
    });
    const sinLimite = trabajador();
    await sinLimite.publicador.procesarSiguiente();
    assert.equal(
      (await fila(saturado.eventId)).intentosPublicacion,
      2147483647,
    );
    await comprobarPublicado(saturado);
    await recibir(saturado);
    assert.equal(
      await prisma.eventoOutboxAuditoria.count({
        where: { fechaPublicacion: null },
      }),
      0,
    );
    await vaciarRepetidos();
    console.log(
      `Repeticiones recibidas y comprobadas contra su original: ${repeticiones}.`,
    );
    console.log(
      'Contador saturado permite publicar; no hay descartes ni pendientes sin resolver: correcto.',
    );
    console.log(
      `Verificación del publicador completada. Base conservada: ${basePruebas}.`,
    );
  } finally {
    if (aplicacion) await aplicacion.close().catch(() => undefined);
    await Promise.allSettled(
      trabajadores.map((trabajador) => trabajador.onModuleDestroy()),
    );
    if (administracion) await administracion.close().catch(() => undefined);
    if (prisma) await prisma.$disconnect();
    await compose(['down', '--remove-orphans']).catch(() => undefined);
    // Solo se retira el directorio temporal creado aquí; no datos ni volúmenes.
    const objetivo = resolve(temporal);
    assert.ok(
      objetivo.startsWith(resolve(tmpdir()) + sep) &&
        objetivo !== resolve(tmpdir()),
    );
    await rm(objetivo, { recursive: true, force: true });
    console.log(
      `Contenedores retirados. Volúmenes de ${proyecto} conservados.`,
    );
  }
}

verificar().catch((error) => {
  console.error('Falló la verificación aislada del publicador:', error);
  process.exitCode = 1;
});
