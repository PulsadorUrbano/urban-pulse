import type { Channel } from 'amqplib';

// El exchange y la clave son del backend; el consumidor solo enlaza su cola.
export const EXCHANGE_EVENTOS = 'urbanpulse.audit';
export const CLAVE_EVENTOS = 'incident.event';

export const COLA_EVENTOS = 'urbanpulse.notifications.events';
export const COLA_REINTENTOS = 'urbanpulse.notifications.retry';
export const COLA_FALLIDOS = 'urbanpulse.notifications.failed';

export const MAX_REINTENTOS = 5;
export const ESPERA_REINTENTO_MS = 60_000;

export async function declararTopologia(
  canal: Channel,
  esperaReintentoMs: number,
): Promise<void> {
  await canal.assertExchange(EXCHANGE_EVENTOS, 'direct', { durable: true, autoDelete: false });
  await canal.assertQueue(COLA_EVENTOS, { durable: true });
  await canal.bindQueue(COLA_EVENTOS, EXCHANGE_EVENTOS, CLAVE_EVENTOS);

  // Al vencer la espera, RabbitMQ devuelve el mensaje directamente a la cola propia.
  // Ni reintentos ni fallidos se enlazan al exchange: auditoría no debe recibirlos.
  // Conserva cada mensaje hasta que la cola de eventos confirma que lo ha guardado:
  // 'at-least-once' solo funciona con una cola quorum y 'reject-publish'.
  await canal.assertQueue(COLA_REINTENTOS, {
    durable: true,
    arguments: {
      'x-queue-type': 'quorum',
      'x-dead-letter-strategy': 'at-least-once',
      'x-overflow': 'reject-publish',
    },
    messageTtl: esperaReintentoMs,
    deadLetterExchange: '',
    deadLetterRoutingKey: COLA_EVENTOS,
  });
  await canal.assertQueue(COLA_FALLIDOS, { durable: true });
}
