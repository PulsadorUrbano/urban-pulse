// Comprueba el consumidor compilado con un RabbitMQ temporal en Docker.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as esperar } from 'node:timers/promises';
import { promisify } from 'node:util';
import { connect } from 'amqplib';
import { ConsumidorService } from '../dist/consumo/consumidor.service.js';

const ejecutar = promisify(execFile);
const docker = async (...argumentos) => (await ejecutar('docker', argumentos)).stdout.trim();
const contenedor = `notificaciones-verificacion-${randomUUID().slice(0, 8)}`;
const [EVENTOS, REINTENTOS, FALLIDOS] = ['events', 'retry', 'failed'].map(
  (nombre) => `urbanpulse.notifications.${nombre}`,
);
const AUDITORIA = 'urbanpulse.audit.events';
const ESPERA_REINTENTO_MS = 300;
const REPETIR_TRASLADO = '-rabbit dead_letter_worker_publisher_confirm_timeout 2000';

async function hasta(descripcion, condicion, limiteMs = 30_000) {
  const limite = Date.now() + limiteMs;
  while (Date.now() < limite) {
    if (await condicion().catch(() => false)) return console.log(`Correcto: ${descripcion}`);
    await esperar(100);
  }
  throw new Error(`No se cumplió: ${descripcion}`);
}

const evento = () => ({
  schemaVersion: 1,
  eventId: randomUUID(),
  incidentId: randomUUID(),
  action: 'incident.created',
});

let consumidor;
let conexion;
try {
  await docker(
    ...['run', '--detach', '--rm', '--name', contenedor, '--publish', '127.0.0.1::5672'],
    ...['--env', 'RABBITMQ_DEFAULT_USER=prueba', '--env', 'RABBITMQ_DEFAULT_PASS=prueba'],
    // Acorta los 3 minutos que RabbitMQ espera antes de repetir un traslado sin confirmar.
    ...['--env', `RABBITMQ_SERVER_ADDITIONAL_ERL_ARGS=${REPETIR_TRASLADO}`],
    ...['--env', 'RABBITMQ_DEFAULT_VHOST=audit', 'rabbitmq:4-management-alpine'],
  );
  const puerto = (await docker('port', contenedor, '5672')).split(':').pop();
  const url = `amqp://prueba:prueba@127.0.0.1:${puerto}/audit`;

  // El consumidor arranca antes que RabbitMQ: también se comprueba la primera reconexión.
  const procesados = [];
  let fallar = () => false;
  let alProcesar = () => undefined;
  const procesador = {
    async procesar({ eventId }) {
      procesados.push(eventId);
      await esperar(0);
      alProcesar(eventId);
      if (fallar(eventId)) throw new Error('Fallo temporal');
    },
  };
  const iniciarConsumidor = () => {
    consumidor = new ConsumidorService(procesador, { habilitado: true, url }, ESPERA_REINTENTO_MS);
    consumidor.onApplicationBootstrap();
  };
  iniciarConsumidor();

  let canal;
  const abrir = async () => {
    conexion = await connect(url);
    conexion.on('error', () => undefined);
    canal = await conexion.createConfirmChannel();
    canal.on('error', () => undefined);
    return true;
  };
  await hasta('RabbitMQ disponible', abrir, 60_000);
  const contar = async (cola) => (await canal.checkQueue(cola)).messageCount;
  const publicar = async (cuerpo) => {
    canal.publish('urbanpulse.audit', 'incident.event', Buffer.from(JSON.stringify(cuerpo)), {
      persistent: true,
      messageId: cuerpo.eventId,
    });
    await canal.waitForConfirms();
  };
  const veces = (id) => procesados.filter((procesado) => procesado === id).length;

  // Misma topología que declara el backend para auditoría.
  await canal.assertExchange('urbanpulse.audit', 'direct', { durable: true });
  await canal.assertQueue(AUDITORIA, { durable: true, arguments: { 'x-queue-type': 'classic' } });
  await canal.bindQueue(AUDITORIA, 'urbanpulse.audit', 'incident.event');
  const colaLista = async () => {
    const consulta = await docker(
      ...['exec', contenedor, 'rabbitmqctl', '--quiet', 'list_queues', '--vhost', 'audit'],
      ...['name', 'consumers'],
    );
    return new RegExp(`${EVENTOS}\\s+1`).test(consulta);
  };
  await hasta('el consumidor se conecta', colaLista);

  const normal = evento();
  await publicar(normal);
  await hasta('procesa el evento', async () => veces(normal.eventId) === 1);
  await hasta('auditoría conserva su copia', async () => (await contar(AUDITORIA)) === 1);

  const temporal = evento();
  fallar = (id) => id === temporal.eventId && veces(id) < 3;
  await publicar(temporal);
  await hasta('un fallo temporal se recupera al tercer intento', async () => veces(temporal.eventId) === 3);

  const persistente = evento();
  fallar = (id) => id === persistente.eventId;
  await publicar(persistente);
  await hasta('un fallo persistente acaba en fallidos', async () => (await contar(FALLIDOS)) === 1);
  assert.equal(veces(persistente.eventId), 6, 'un intento y cinco reintentos');

  await publicar({ ...evento(), schemaVersion: 2 });
  await hasta('un evento inválido va a fallidos', async () => (await contar(FALLIDOS)) === 2);
  const codigos = [];
  for (let i = 0; i < 2; i++) {
    const mensaje = await canal.get(FALLIDOS);
    codigos.push(mensaje.properties.headers['x-notifications-codigo']);
  }
  assert.deepEqual(codigos.sort(), ['EVENTO_INVALIDO', 'REINTENTOS_AGOTADOS']);
  await hasta('auditoría no recibe los reintentos', async () => (await contar(AUDITORIA)) === 4);

  await docker('exec', contenedor, 'rabbitmqctl', 'stop_app');
  await docker('exec', contenedor, 'rabbitmqctl', 'start_app');
  await hasta('RabbitMQ vuelve tras reiniciarse', abrir);
  await hasta('el consumidor se reconecta', colaLista);
  assert.equal(await contar(FALLIDOS), 2, 'los fallidos sobreviven al reinicio');
  const posterior = evento();
  await publicar(posterior);
  await hasta('procesa eventos tras reconectar', async () => veces(posterior.eventId) === 1);

  // Sin la cola de eventos al vencer la espera, el reintento debe conservarse.
  const retenido = evento();
  fallar = (id) => id === retenido.eventId;
  // Se detiene mientras procesa: el evento pasa a reintentos y no vuelve a consumirse.
  let parada;
  alProcesar = (id) => {
    if (id === retenido.eventId) parada ??= consumidor.onModuleDestroy();
  };
  await publicar(retenido);
  await hasta('el evento pasa a reintentos', async () => parada !== undefined);
  await parada;
  const { messageCount } = await canal.deleteQueue(EVENTOS);
  assert.equal(messageCount, 0, 'el evento sigue en reintentos al eliminar la cola');
  assert.equal(veces(retenido.eventId), 1);
  await esperar(ESPERA_REINTENTO_MS * 5);
  // Se restaura sin consumidor para comparar el mensaje recuperado.
  await canal.assertQueue(EVENTOS, { durable: true });
  await canal.bindQueue(EVENTOS, 'urbanpulse.audit', 'incident.event');
  await hasta('el reintento vuelve al restaurar la cola', async () => (await contar(EVENTOS)) === 1);
  const recuperado = await canal.get(EVENTOS);
  assert.deepEqual(JSON.parse(recuperado.content.toString()), retenido);
  assert.equal(recuperado.properties.messageId, retenido.eventId);
  assert.equal(recuperado.properties.headers['x-notifications-intento'], 1);
  canal.nack(recuperado);
  fallar = () => false;
  iniciarConsumidor();
  await hasta('procesa el reintento recuperado', async () => veces(retenido.eventId) === 2);

  // La parada espera al evento en curso y a que RabbitMQ aplique su confirmación.
  const enCurso = evento();
  parada = undefined;
  alProcesar = (id) => {
    if (id === enCurso.eventId) parada ??= consumidor.onModuleDestroy();
  };
  await publicar(enCurso);
  await hasta('se detiene con un evento en curso', async () => parada !== undefined);
  await parada;
  assert.equal(await contar(EVENTOS), 0, 'el evento procesado no se entrega de nuevo');
  const pendiente = evento();
  await publicar(pendiente);
  await hasta('con el servicio parado, el evento espera', async () => (await contar(EVENTOS)) === 1);
  assert.equal(await contar(REINTENTOS), 0);
  console.log('Verificación completada.');
} finally {
  await consumidor?.onModuleDestroy();
  await conexion?.close().catch(() => undefined);
  await docker('stop', '--time', '1', contenedor).catch(() => undefined);
}
