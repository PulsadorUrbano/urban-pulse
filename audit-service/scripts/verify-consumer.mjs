import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn, fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { PrismaService } from '../dist/persistence/prisma.service.js';
import { EventStoreService } from '../dist/consumer/services/event-store.service.js';
import { GapDetectorService } from '../dist/consumer/services/gap-detector.service.js';
import { AuditConsumerService } from '../dist/consumer/services/audit-consumer.service.js';
import { ConsumerTransportService } from '../dist/consumer/services/consumer-transport.service.js';
import { validateEvent } from '../dist/consumer/validation/validate-event.js';
import {
  EVENTS_QUEUE,
  RETRY_QUEUE,
  FAILED_QUEUE,
  EXCHANGE,
  fingerprint,
  transferProperties,
} from '../dist/consumer/config/metadata.js';
import { replayFailed } from '../dist/cli/replay-failed.js';

const service = fileURLToPath(new URL('../', import.meta.url));
const identificador = randomUUID().replaceAll('-', '');
const proyecto = `urbanpulse-consumidor-${identificador.slice(0, 10)}`;
const basePruebas = `consumidor_${identificador}`;
const composeBase = [
  'compose',
  '--file',
  join(service, 'test/consumer/infra/compose.yml'),
  '--project-name',
  proyecto,
];
const conocidos = new Map();
const hijos = new Set();
const transportes = new Set();
let prisma, urlSql, urlRabbit, inspector;
let repeticiones = 0;

function run(
  programa,
  args,
  { input = '', environment = process.env, capturar = false } = {},
) {
  return new Promise((resolve, reject) => {
    const proceso = spawn(programa, args, {
      cwd: service,
      env: environment,
      windowsHide: true,
      stdio: ['pipe', capturar ? 'pipe' : 'inherit', 'inherit'],
    });
    let output = '';
    if (capturar)
      proceso.stdout.setEncoding('utf8').on('data', (dato) => {
        output += dato;
      });
    proceso.once('error', reject);
    proceso.once('close', (codigo) =>
      codigo === 0
        ? resolve(output)
        : reject(new Error(`${programa}: código ${codigo}`)),
    );
    proceso.stdin.on('error', () => {});
    proceso.stdin.end(input);
  });
}
const compose = (args, options) =>
  run('docker', [...composeBase, ...args], options);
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
      basePruebas,
    ],
    { input, capturar: true },
  );
async function port(contenedor, interno) {
  return Number(
    (await compose(['port', contenedor, String(interno)], { capturar: true }))
      .trim()
      .split(':')
      .at(-1),
  );
}
async function actualizarPuertos() {
  urlSql = `postgresql://audit_check:audit_check_password@127.0.0.1:${await port('audit-db', 5432)}/${basePruebas}`;
  urlRabbit = `amqp://audit_check:broker_check_password@127.0.0.1:${await port('rabbitmq', 5672)}/audit?heartbeat=10`;
}
async function hasta(check, descripcion, deadline = 30000) {
  const fin = Date.now() + deadline;
  let ultimo;
  while (Date.now() < fin) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      ultimo = error;
    }
    await pausa(200);
  }
  throw new Error(`Espera agotada: ${descripcion}`, { cause: ultimo });
}
function event(incidentId = randomUUID(), incidentVersion = 1) {
  return {
    schemaVersion: 1,
    eventId: randomUUID(),
    incidentId,
    incidentVersion,
    action: 'incident.priority_changed',
    actor: { type: 'service', id: 'backend.priority' },
    occurredAt: '2026-12-13T10:00:00.123Z',
    correlationId: randomUUID(),
    reason: { text: 'Verificación aislada', truncated: false },
    changes: { priority: { before: 'low', after: 'high' } },
  };
}
function message(
  eventoEntrada,
  body = Buffer.from(JSON.stringify(eventoEntrada)),
) {
  const properties = {
    deliveryMode: 2,
    contentType: 'application/json',
    contentEncoding: 'utf-8',
    messageId: eventoEntrada.eventId,
    correlationId: eventoEntrada.correlationId,
    type: eventoEntrada.action,
    headers: {},
  };
  const result = { content: body, properties };
  conocidos.set(fingerprint(result), {
    body,
    identity: [properties.messageId, properties.correlationId, properties.type],
  });
  return result;
}
function comprobarOriginal(entrega) {
  const conocido = conocidos.get(fingerprint(entrega));
  assert.ok(conocido, `Mensaje desconocido: ${entrega.properties.messageId}`);
  assert.deepEqual(entrega.content, conocido.body);
  assert.deepEqual(
    [
      entrega.properties.messageId,
      entrega.properties.correlationId,
      entrega.properties.type,
    ],
    conocido.identity,
  );
}
async function transport() {
  const instance = new ConsumerTransportService(urlRabbit);
  transportes.add(instance);
  return { instance, session: await instance.open() };
}
async function publish(
  original,
  key = 'incident.event',
  properties = original.properties,
) {
  await inspector.instance.publish(inspector.session, key, original.content, {
    ...properties,
    persistent: true,
    mandatory: true,
  });
}
// Los ajenos permanecen sin ack hasta cerrar el canal, nunca se descartan para encontrar otro.
async function tomar(queue, id, deadline = 30000) {
  return hasta(
    async () => {
      const channel = await inspector.session.connection.createChannel();
      channel.on('error', () => {});
      let seleccionado;
      try {
        for (let index = 0; index < 100; index++) {
          const entrega = await channel.get(queue, { noAck: false });
          if (!entrega) break;
          comprobarOriginal(entrega);
          if (fingerprint(entrega) === id) {
            seleccionado = entrega;
            break;
          }
        }
        if (seleccionado)
          return {
            message: seleccionado,
            channel,
            close: async () => {
              await channel.close().catch(() => {});
            },
          };
      } finally {
        if (!seleccionado) await channel.close().catch(() => {});
      }
      return undefined;
    },
    `mensaje ${id} en ${queue}`,
    deadline,
  );
}
async function retirarPrueba(queue, id) {
  const entrega = await tomar(queue, id);
  entrega.channel.ack(entrega.message);
  await entrega.close();
  return entrega.message;
}
async function row(id) {
  return prisma.eventoAuditoria.findUnique({ where: { eventId: id } });
}

async function trabajador(mode = 'normal') {
  const hijo = fork(join(service, 'scripts/consumer-probe.mjs'), [mode], {
    cwd: service,
    env: {
      ...process.env,
      AUDIT_VERIFICACION_AISLADA: proyecto,
      AUDIT_DATABASE_URL: urlSql,
      AUDIT_RABBITMQ_URL: urlRabbit,
    },
    windowsHide: true,
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  hijos.add(hijo);
  const mensajes = [];
  hijo.on('message', (dato) => mensajes.push(dato));
  hijo.once('exit', () => hijos.delete(hijo));
  await hasta(() => {
    if (hijo.exitCode !== null)
      throw new Error('Trabajador terminó antes de arrancar');
    return mensajes.some((dato) => dato.tipo === 'listo');
  }, 'arranque de proceso');
  return { hijo, mensajes };
}
async function cerrarTrabajador(trabajadorEntrada, forzar = false) {
  const hijo = trabajadorEntrada.hijo;
  const closed = new Promise((resolve) => hijo.once('exit', resolve));
  if (forzar) hijo.kill('SIGKILL');
  else hijo.send('cerrar');
  const result = await Promise.race([
    closed.then(() => true),
    pausa(7000).then(() => false),
  ]);
  if (!result) {
    hijo.kill('SIGKILL');
    await closed;
    throw new Error('El proceso no cerró ordenadamente');
  }
}
function consumerInstance(persistence, t) {
  return new AuditConsumerService(persistence, t, false);
}

async function verificar() {
  await run('docker', ['info', '--format', '{{.ServerVersion}}'], {
    capturar: true,
  });
  console.log(
    `Proyecto aislado ${proyecto}; base ${basePruebas}. Volúmenes conservados.`,
  );
  try {
    await compose(['config', '--quiet']);
    await compose(['up', '-d', '--wait', '--wait-timeout', '240']);
    await compose([
      'exec',
      '-T',
      'audit-db',
      'psql',
      '-U',
      'audit_check',
      '-d',
      'audit_check',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      `CREATE DATABASE "${basePruebas}";`,
    ]);
    await actualizarPuertos();
    const migrar = () =>
      run(
        process.execPath,
        [
          'node_modules/prisma/build/index.js',
          'migrate',
          'deploy',
          '--config',
          'prisma7.config.ts',
        ],
        { environment: { ...process.env, AUDIT_DATABASE_URL: urlSql } },
      );
    await migrar();
    prisma = new PrismaService(urlSql);
    const persistence = new EventStoreService(prisma);
    const huecos = new GapDetectorService(prisma);
    inspector = await transport();
    const previo = event();
    const previoMensaje = message(previo);
    assert.equal(
      await persistence.process(
        validateEvent(previoMensaje.content, previoMensaje.properties),
      ),
      'INSERTADO',
    );
    const fechaPrevia = (await row(previo.eventId)).receivedAt;
    await migrar();
    assert.deepEqual((await row(previo.eventId)).receivedAt, fechaPrevia);
    await sql(`DO $verificar$ BEGIN
      BEGIN UPDATE audit_events SET schema_version=1; RAISE EXCEPTION 'UPDATE permitido'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      BEGIN DELETE FROM audit_events; RAISE EXCEPTION 'DELETE permitido'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      BEGIN TRUNCATE audit_events; RAISE EXCEPTION 'TRUNCATE permitido'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      IF EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='audit_events'::regclass AND contype='f') THEN RAISE EXCEPTION 'Relación externa inesperada'; END IF;
    END $verificar$;`);
    console.log(
      'Migración/reaplicación con fila previa y protección de solo adición: correctas.',
    );

    // Restricciones concurrentes reales y comparación por todos los campos.
    const concurrente = event();
    const concurrenteMensaje = message(concurrente);
    const validado = validateEvent(
      concurrenteMensaje.content,
      concurrenteMensaje.properties,
    );
    const resultados = await Promise.all(
      Array.from({ length: 8 }, () =>
        new EventStoreService(prisma).process(validado),
      ),
    );
    assert.equal(resultados.filter((value) => value === 'INSERTADO').length, 1);
    assert.equal(resultados.filter((value) => value === 'DUPLICADO').length, 7);
    const originalConcurrente = await row(concurrente.eventId);
    const reordenado = message(
      concurrente,
      Buffer.from(
        JSON.stringify({
          ...Object.fromEntries(Object.entries(concurrente).reverse()),
          changes: { priority: { after: 'high', before: 'low' } },
        }),
      ),
    );
    assert.equal(
      await persistence.process(
        validateEvent(reordenado.content, reordenado.properties),
      ),
      'DUPLICADO',
    );
    assert.deepEqual(await row(concurrente.eventId), originalConcurrente);
    const conflicto = {
      ...concurrente,
      reason: { text: 'Contenido diferente', truncated: false },
    };
    const conflictoMensaje = message(conflicto);
    assert.equal(
      await persistence.process(
        validateEvent(conflictoMensaje.content, conflictoMensaje.properties),
      ),
      'CONFLICTO_EVENTO',
    );
    const alternativo = { ...concurrente, eventId: randomUUID() };
    const alternativoMensaje = message(alternativo);
    assert.equal(
      await persistence.process(
        validateEvent(
          alternativoMensaje.content,
          alternativoMensaje.properties,
        ),
      ),
      'CONFLICTO_VERSION',
    );
    const idDesorden = randomUUID();
    for (const version of [3, 1, 2]) {
      const e = event(idDesorden, version),
        m = message(e);
      await persistence.process(validateEvent(m.content, m.properties));
      assert.deepEqual(
        await huecos.detect(idDesorden),
        version === 3
          ? [{ desde: 1, hasta: 2 }]
          : version === 1
            ? [{ desde: 2, hasta: 2 }]
            : [],
      );
    }
    console.log(
      'Ocho inserciones concurrentes, igualdad semántica, conflictos y huecos 3/1/2: correctos.',
    );

    // Dos procesos de producción consumiendo simultáneamente.
    const firstValue = await trabajador(),
      second = await trabajador();
    const lote = Array.from({ length: 8 }, () => event());
    for (const e of lote) {
      const m = message(e);
      await publish(m);
      await publish(m);
    }
    await publish(conflictoMensaje);
    await publish(alternativoMensaje);
    const invalido = message(event(), Buffer.from([0xff, 0x00]));
    await publish(invalido);
    await hasta(
      async () =>
        (await prisma.eventoAuditoria.count({
          where: { eventId: { in: lote.map((e) => e.eventId) } },
        })) === lote.length,
      'lote con dos consumidores',
    );
    for (const m of [conflictoMensaje, alternativoMensaje, invalido])
      await retirarPrueba(FAILED_QUEUE, fingerprint(m));
    await hasta(
      async () =>
        (await inspector.session.main.checkQueue(EVENTS_QUEUE)).messageCount ===
        0,
      'drenaje del lote',
    );
    await cerrarTrabajador(firstValue);
    await cerrarTrabajador(second);
    // Cancelar puede devolver una entrega que aún no tenía ack; consumir otra vez si ocurre.
    if (
      (await inspector.session.main.checkQueue(EVENTS_QUEUE)).messageCount > 0
    ) {
      const drenaje = await trabajador();
      await hasta(
        async () =>
          (await inspector.session.main.checkQueue(EVENTS_QUEUE))
            .messageCount === 0,
        'reentregas conocidas al cerrar',
      );
      await cerrarTrabajador(drenaje);
    }
    for (const e of lote)
      assert.equal(
        await prisma.eventoAuditoria.count({ where: { eventId: e.eventId } }),
        1,
      );
    console.log(
      'Dos procesos consumidores, entregas repetidas, inválidos y conflictos en failed: correctos.',
    );

    // Proceso detenido con mensaje pendiente y caída tras commit real antes de ack.
    const antesArranque = event(),
      antesMensaje = message(antesArranque);
    await publish(antesMensaje);
    const caida = await trabajador('commit-sin-ack');
    await hasta(
      () =>
        caida.mensajes.some(
          (dato) =>
            dato.tipo === 'commit' && dato.eventId === antesArranque.eventId,
        ),
      'commit antes de ack',
    );
    const guardado = await row(antesArranque.eventId);
    assert.ok(guardado);
    await cerrarTrabajador(caida, true);
    const recuperado = await trabajador();
    await hasta(
      async () =>
        (await inspector.session.main.checkQueue(EVENTS_QUEUE)).messageCount ===
        0,
      'consumo tras caída',
    );
    await cerrarTrabajador(recuperado);
    assert.deepEqual(await row(antesArranque.eventId), guardado);
    repeticiones++;
    console.log(
      'Pendiente con servicio detenido y SIGKILL tras commit real/antes de ack: recuperación sin modificar fila.',
    );

    // Sesión manual real para inyectar fallo SQL/confirmación sin alterar src/.
    const dbCaida = event(),
      dbMensaje = message(dbCaida);
    await publish(dbMensaje);
    await compose(['stop', 'audit-db']);
    const manual = await transport();
    let entrega = await tomar(EVENTS_QUEUE, fingerprint(dbMensaje));
    await consumerInstance(persistence, manual.instance).processDelivery(
      manual.session,
      entrega.channel,
      entrega.message,
      false,
    );
    await entrega.close();
    let retry = await tomar(RETRY_QUEUE, fingerprint(dbMensaje));
    assert.equal(retry.message.properties.headers['x-audit-intento'], 1);
    assert.ok(
      Date.parse(retry.message.properties.headers['x-audit-no-antes']) >
        Date.now() - 1500,
    );
    await retry.close(); // Recuperación por cierre sin ack conserva fecha/contador.
    await compose(['up', '-d', '--wait', 'audit-db']);
    await actualizarPuertos();
    await prisma.beforeApplicationShutdown();
    prisma = new PrismaService(urlSql);
    const persistenciaRecuperada = new EventStoreService(prisma);
    retry = await tomar(RETRY_QUEUE, fingerprint(dbMensaje));
    const inicioEspera = Date.now();
    const notBefore = Date.parse(
      retry.message.properties.headers['x-audit-no-antes'],
    );
    await consumerInstance(
      persistenciaRecuperada,
      manual.instance,
    ).processDelivery(manual.session, retry.channel, retry.message, true);
    await retry.close();
    assert.ok(Date.now() >= Math.max(notBefore, inicioEspera));
    assert.ok(await row(dbCaida.eventId));
    console.log(
      'audit-db detenida y recuperada: retry persistido y posterior commit correctos.',
    );

    // Agotamiento real durante caída de base, con esperas 1/5/30 intactas.
    const agotado = event(),
      agotadoMensaje = message(agotado);
    await publish(agotadoMensaje);
    await compose(['stop', 'audit-db']);
    entrega = await tomar(EVENTS_QUEUE, fingerprint(agotadoMensaje));
    await consumerInstance(
      persistenciaRecuperada,
      manual.instance,
    ).processDelivery(manual.session, entrega.channel, entrega.message, false);
    await entrega.close();
    for (let attempt = 1; attempt <= 3; attempt++) {
      retry = await tomar(RETRY_QUEUE, fingerprint(agotadoMensaje));
      assert.equal(
        retry.message.properties.headers['x-audit-intento'],
        attempt,
      );
      const date = Date.parse(
        retry.message.properties.headers['x-audit-no-antes'],
      );
      await consumerInstance(
        persistenciaRecuperada,
        manual.instance,
      ).processDelivery(manual.session, retry.channel, retry.message, true);
      await retry.close();
      assert.ok(Date.now() >= date);
    }
    const failed = await tomar(FAILED_QUEUE, fingerprint(agotadoMensaje));
    assert.equal(
      failed.message.properties.headers['x-audit-codigo'],
      'REINTENTOS_AGOTADOS',
    );
    await failed.close();
    await compose(['up', '-d', '--wait', 'audit-db']);
    await actualizarPuertos();
    await prisma.beforeApplicationShutdown();
    prisma = new PrismaService(urlSql);
    assert.equal(
      (
        await replayFailed(
          new ConsumerTransportService(urlRabbit),
          fingerprint(agotadoMensaje),
          false,
        )
      ).resultado,
      'INSPECCIONADO',
    );
    assert.equal(
      (
        await replayFailed(
          new ConsumerTransportService(urlRabbit),
          fingerprint(agotadoMensaje),
          true,
        )
      ).resultado,
      'REENVIADO',
    );
    const receptor = await trabajador();
    await hasta(() => row(agotado.eventId), 'reenvío tras recuperar SQL');
    await cerrarTrabajador(receptor);
    console.log(
      'Tres reintentos reales con esperas 1/5/30, agotamiento, inspección y reenvío: correctos.',
    );

    // Fallo de ruta real antes de retirar original; confirmar oculta es simulación explícita.
    const fallosRuta = async (key, colaDestino, sqlFalla) => {
      const e = event(),
        m = message(e, sqlFalla ? undefined : Buffer.from('{invalido'));
      await publish(m);
      const t = await transport();
      const original = await tomar(EVENTS_QUEUE, fingerprint(m));
      await inspector.session.main.unbindQueue(colaDestino, EXCHANGE, key);
      const p = sqlFalla
        ? {
            process: async () => {
              throw new Error('SQL simulado para aislar transporte');
            },
          }
        : new EventStoreService(prisma);
      await assert.rejects(
        consumerInstance(p, t.instance).processDelivery(
          t.session,
          original.channel,
          original.message,
          false,
        ),
      );
      await original.close();
      t.instance.close();
      const sigue = await tomar(EVENTS_QUEUE, fingerprint(m));
      await sigue.close();
      await inspector.session.main.bindQueue(colaDestino, EXCHANGE, key);
      const nuevo = await transport();
      const reentrega = await tomar(EVENTS_QUEUE, fingerprint(m));
      await consumerInstance(p, nuevo.instance).processDelivery(
        nuevo.session,
        reentrega.channel,
        reentrega.message,
        false,
      );
      await reentrega.close();
      await retirarPrueba(colaDestino, fingerprint(m));
      nuevo.instance.close();
    };
    await fallosRuta('incident.retry', RETRY_QUEUE, true);
    await fallosRuta('incident.failed', FAILED_QUEUE, false);
    console.log(
      'Return real al faltar rutas retry/failed: original recuperable y traslado tras reparar binding.',
    );

    const incierto = event(),
      inciertoMensaje = message(incierto, Buffer.from('no-json'));
    await publish(inciertoMensaje);
    const tIncierto = await transport();
    const entregaIncierta = await tomar(
      EVENTS_QUEUE,
      fingerprint(inciertoMensaje),
    );
    const publicarReal = tIncierto.instance.publish.bind(tIncierto.instance);
    tIncierto.instance.publish = async (...args) => {
      await publicarReal(...args);
      throw new Error('Confirmación real ocultada al consumidor');
    };
    await assert.rejects(
      consumerInstance(
        new EventStoreService(prisma),
        tIncierto.instance,
      ).processDelivery(
        tIncierto.session,
        entregaIncierta.channel,
        entregaIncierta.message,
        false,
      ),
    );
    await entregaIncierta.close();
    tIncierto.instance.close();
    const destinoConfirmado = await retirarPrueba(
      FAILED_QUEUE,
      fingerprint(inciertoMensaje),
    );
    comprobarOriginal(destinoConfirmado);
    const originalIncierto = await tomar(
      EVENTS_QUEUE,
      fingerprint(inciertoMensaje),
    );
    originalIncierto.channel.ack(originalIncierto.message);
    await originalIncierto.close();
    repeticiones++;
    console.log(
      'Confirmación real de traslado ocultada: destino conservado y original todavía recuperable. No es partición de red.',
    );

    // CLI sin destino y segundo ciclo manual, sobre una copia de failed conocida.
    const cliEvento = event(),
      cliMensaje = message(cliEvento);
    const cliId = fingerprint(cliMensaje);
    await publish(
      cliMensaje,
      'incident.failed',
      transferProperties(
        cliMensaje,
        { attempt: 3, replays: 0, notBefore: 0 },
        'REINTENTOS_AGOTADOS',
      ),
    );
    const cliTransporte = new ConsumerTransportService(urlRabbit);
    const abrirCli = cliTransporte.open.bind(cliTransporte);
    cliTransporte.open = async () => {
      const s = await abrirCli();
      await s.main.unbindQueue(EVENTS_QUEUE, EXCHANGE, 'incident.event');
      return s;
    };
    await assert.rejects(replayFailed(cliTransporte, cliId, true));
    const conservaCli = await tomar(FAILED_QUEUE, cliId);
    await conservaCli.close();
    await inspector.session.main.bindQueue(
      EVENTS_QUEUE,
      EXCHANGE,
      'incident.event',
    );
    assert.equal(
      (await replayFailed(new ConsumerTransportService(urlRabbit), cliId, true))
        .resultado,
      'REENVIADO',
    );
    const reenviado = await tomar(EVENTS_QUEUE, cliId);
    assert.equal(reenviado.message.properties.headers['x-audit-reenvios'], 1);
    await publish(
      reenviado.message,
      'incident.failed',
      transferProperties(
        reenviado.message,
        { attempt: 3, replays: 1, notBefore: 0 },
        'REINTENTOS_AGOTADOS',
      ),
    );
    reenviado.channel.ack(reenviado.message);
    await reenviado.close();
    await assert.rejects(
      replayFailed(new ConsumerTransportService(urlRabbit), cliId, true),
      /REENVIO_AGOTADO/,
    );
    await retirarPrueba(FAILED_QUEUE, cliId);
    console.log(
      'Reenvío sin destino conserva failed; reenvío posterior válido y segundo ciclo rechazado.',
    );

    // Corte real del socket tras enviar, sin afirmar si el broker alcanzó a conservar copia.
    const corteMensaje = message(event(), Buffer.from('json inválido'));
    await publish(corteMensaje);
    const corte = await transport();
    const corteEntrega = await tomar(EVENTS_QUEUE, fingerprint(corteMensaje));
    const enviarAntesCorte = corte.session.publication.publish.bind(
      corte.session.publication,
    );
    corte.session.publication.publish = (...args) => {
      const result = enviarAntesCorte(...args);
      queueMicrotask(() => corte.instance.invalidate(corte.session));
      return result;
    };
    await assert.rejects(
      consumerInstance(
        new EventStoreService(prisma),
        corte.instance,
      ).processDelivery(
        corte.session,
        corteEntrega.channel,
        corteEntrega.message,
        false,
      ),
    );
    await corteEntrega.close();
    const trasCorte = await tomar(EVENTS_QUEUE, fingerprint(corteMensaje));
    comprobarOriginal(trasCorte.message);
    trasCorte.channel.ack(trasCorte.message);
    await trasCorte.close();
    console.log(
      'Socket real cortado durante traslado: original recuperable, posible copia en failed admitida.',
    );

    const ackMensaje = message(
      event(),
      Buffer.from('inválido para probar ack perdido'),
    );
    await publish(ackMensaje);
    const ackTraslado = await transport();
    const ackEntrega = await tomar(EVENTS_QUEUE, fingerprint(ackMensaje));
    const canalSinAck = new Proxy(ackEntrega.channel, {
      get(object, key) {
        if (key === 'ack')
          return () => {
            throw new Error('Ack de origen interrumpido después del traslado');
          };
        const value = Reflect.get(object, key);
        return typeof value === 'function' ? value.bind(object) : value;
      },
    });
    await assert.rejects(
      consumerInstance(
        new EventStoreService(prisma),
        ackTraslado.instance,
      ).processDelivery(
        ackTraslado.session,
        canalSinAck,
        ackEntrega.message,
        false,
      ),
    );
    await ackEntrega.close();
    await retirarPrueba(FAILED_QUEUE, fingerprint(ackMensaje));
    const ackOriginal = await tomar(EVENTS_QUEUE, fingerprint(ackMensaje));
    await consumerInstance(
      new EventStoreService(prisma),
      ackTraslado.instance,
    ).processDelivery(
      ackTraslado.session,
      ackOriginal.channel,
      ackOriginal.message,
      false,
    );
    await ackOriginal.close();
    await retirarPrueba(FAILED_QUEUE, fingerprint(ackMensaje));
    repeticiones++;
    console.log(
      'Fallo controlado entre traslado confirmado y ack: reentrega idéntica y segunda copia verificadas.',
    );

    const cliInciertoMensaje = message(event());
    const cliInciertoId = fingerprint(cliInciertoMensaje);
    await publish(
      cliInciertoMensaje,
      'incident.failed',
      transferProperties(
        cliInciertoMensaje,
        { attempt: 3, replays: 0, notBefore: 0 },
        'REINTENTOS_AGOTADOS',
      ),
    );
    const cliIncierto = new ConsumerTransportService(urlRabbit);
    const publicarCliReal = cliIncierto.publish.bind(cliIncierto);
    cliIncierto.publish = async (...args) => {
      await publicarCliReal(...args);
      throw new Error('Confirmación de reenvío ocultada');
    };
    await assert.rejects(replayFailed(cliIncierto, cliInciertoId, true));
    await retirarPrueba(FAILED_QUEUE, cliInciertoId);
    const cliCopia = await retirarPrueba(EVENTS_QUEUE, cliInciertoId);
    assert.equal(cliCopia.properties.headers['x-audit-reenvios'], 1);
    repeticiones++;
    console.log(
      'Confirmación real de reenvío ocultada: failed original y nueva entrega conservados.',
    );

    // La CLI no confirma ajenos ni recorre un lote sin límite.
    const ajenos = Array.from({ length: 101 }, () => message(event()));
    for (const m of ajenos)
      await publish(
        m,
        'incident.failed',
        transferProperties(
          m,
          { attempt: 3, replays: 0, notBefore: 0 },
          'REINTENTOS_AGOTADOS',
        ),
      );
    const antesLote = (await inspector.session.main.checkQueue(FAILED_QUEUE))
      .messageCount;
    const noEncontrado = await replayFailed(
      new ConsumerTransportService(urlRabbit),
      fingerprint(ajenos.at(-1)),
      true,
    );
    assert.equal(noEncontrado.resultado, 'NO_ENCONTRADO_EN_LOTE');
    await hasta(
      async () =>
        (await inspector.session.main.checkQueue(FAILED_QUEUE)).messageCount ===
        antesLote,
      'devolución de ajenos del lote',
    );
    // Retirar solo estas fixtures ya comprobadas, sin purgar la cola ni ocultar desconocidos.
    for (const m of ajenos) await retirarPrueba(FAILED_QUEUE, fingerprint(m));
    console.log(
      'CLI sobre lote de más de 100: límite y conservación de mensajes ajenos correctos.',
    );

    // Reinicio con mensajes confirmados en cada cola. Solo se cierran recursos de prueba.
    const persistentes = [message(event()), message(event()), message(event())];
    await publish(persistentes[0]);
    const propiedadesPersistidas = transferProperties(
      persistentes[1],
      { attempt: 2, replays: 0, notBefore: Date.now() + 5000 },
      'TRANSITORIO',
    );
    await publish(persistentes[1], 'incident.retry', propiedadesPersistidas);
    await publish(
      persistentes[2],
      'incident.failed',
      transferProperties(
        persistentes[2],
        { attempt: 3, replays: 0, notBefore: 0 },
        'REINTENTOS_AGOTADOS',
      ),
    );
    for (const t of transportes) t.close();
    await compose(['restart', 'rabbitmq']);
    await compose(['up', '-d', '--wait', 'rabbitmq']);
    await actualizarPuertos();
    inspector = await hasta(
      () => transport(),
      'RabbitMQ local tras reinicio',
      45000,
    );
    const queues = [EVENTS_QUEUE, RETRY_QUEUE, FAILED_QUEUE];
    for (let index = 0; index < 3; index++) {
      const entregaPersistida = await retirarPrueba(
        queues[index],
        fingerprint(persistentes[index]),
      );
      if (index === 1) {
        assert.equal(
          entregaPersistida.properties.headers['x-audit-intento'],
          2,
        );
        assert.equal(
          entregaPersistida.properties.headers['x-audit-no-antes'],
          propiedadesPersistidas.headers['x-audit-no-antes'],
        );
      }
    }
    assert.deepEqual((await row(previo.eventId)).receivedAt, fechaPrevia);
    console.log(
      'Reinicio RabbitMQ: cuerpos/identidades de principal, retry y failed persistidos.',
    );
    console.log(
      `Verificación completada. ${repeticiones} casos de reentrega/traslado incierto comprobados; no se garantiza exactamente una vez.`,
    );
  } finally {
    for (const hijo of hijos) hijo.kill('SIGKILL');
    for (const t of transportes) t.close();
    if (prisma) await prisma.beforeApplicationShutdown().catch(() => {});
    await compose(['down', '--remove-orphans']);
    console.log(
      `Retirados contenedores/red de ${proyecto}; volúmenes conservados.`,
    );
  }
}
await verificar();
