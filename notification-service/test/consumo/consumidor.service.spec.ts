import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { ConsumeMessage } from 'amqplib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsumidorService } from '../../src/consumo/consumidor.service.js';

const conectar = vi.hoisted(() => vi.fn());
vi.mock('amqplib', () => ({ connect: conectar }));
// Los relojes simulados no alcanzan node:timers/promises: se redirige al reloj global.
vi.mock('node:timers/promises', () => ({
  setTimeout: (ms: number, valor: unknown, { signal }: { signal?: AbortSignal } = {}) =>
    new Promise((resolver, rechazar) => {
      setTimeout(() => resolver(valor), ms);
      signal?.addEventListener('abort', () => rechazar(new Error('Cancelado')));
    }),
}));

const EVENTOS = 'urbanpulse.notifications.events';
const REINTENTOS = 'urbanpulse.notifications.retry';
const FALLIDOS = 'urbanpulse.notifications.failed';
const URL = 'amqp://usuario:secreto@localhost/audit';
const evento = {
  schemaVersion: 1,
  eventId: '11111111-1111-4111-8111-111111111111',
  incidentId: '22222222-2222-4222-8222-222222222222',
  action: 'incident.created',
};

type Entregar = (mensaje: ConsumeMessage | null) => void;
type Confirmar = (error: Error | null) => void;

class CanalFalso extends EventEmitter {
  entregar: Entregar = () => undefined;
  assertExchange = vi.fn(async () => undefined);
  assertQueue = vi.fn(async (_cola: string, _opciones: unknown) => undefined);
  bindQueue = vi.fn(async (..._argumentos: unknown[]) => undefined);
  prefetch = vi.fn(async () => undefined);
  ack = vi.fn();
  close = vi.fn(async () => {
    this.emit('close');
  });
  consume = vi.fn(async (_cola: string, entregar: Entregar) => {
    this.entregar = entregar;
  });
  sendToQueue = vi.fn(
    (_cola: string, _cuerpo: Buffer, _opciones: unknown, confirmar: Confirmar) => confirmar(null),
  );
}

class ConexionFalsa extends EventEmitter {
  readonly canal = new CanalFalso();
  createConfirmChannel = vi.fn(async () => this.canal);
  close = vi.fn(async () => {
    this.emit('close');
  });
}

function mensaje(contenido: unknown, headers: Record<string, unknown> = {}): ConsumeMessage {
  return {
    content: Buffer.from(JSON.stringify(contenido)),
    fields: {},
    properties: { messageId: evento.eventId, type: 'incident.created', headers },
  } as unknown as ConsumeMessage;
}

describe('Consumidor de eventos', () => {
  const procesar = vi.fn<(recibido: unknown) => Promise<void>>();
  let conexion: ConexionFalsa;
  let consumidor: ConsumidorService;
  let avisos: { mock: { calls: unknown[][] } };

  beforeEach(() => {
    vi.useFakeTimers();
    procesar.mockReset().mockResolvedValue(undefined);
    conexion = new ConexionFalsa();
    conectar.mockReset().mockImplementation(async () => conexion);
    avisos = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    consumidor = new ConsumidorService({ procesar }, { habilitado: true, url: URL });
  });

  afterEach(async () => {
    await consumidor.onModuleDestroy();
    vi.useRealTimers();
  });

  async function iniciar(): Promise<CanalFalso> {
    consumidor.onApplicationBootstrap();
    await vi.waitFor(() => expect(conexion.canal.consume).toHaveBeenCalled());
    await avanzar();
    return conexion.canal;
  }

  const avanzar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

  it('no conecta si está desactivado', async () => {
    const apagado = new ConsumidorService({ procesar }, { habilitado: false, url: '' });
    apagado.onApplicationBootstrap();
    await avanzar();
    expect(conectar).not.toHaveBeenCalled();
    await apagado.onModuleDestroy();
  });

  it('enlaza solo su cola de eventos al exchange', async () => {
    const canal = await iniciar();
    expect(canal.bindQueue.mock.calls).toEqual([[EVENTOS, 'urbanpulse.audit', 'incident.event']]);
    expect(canal.assertQueue.mock.calls.map(([cola]) => cola)).toEqual([
      EVENTOS,
      REINTENTOS,
      FALLIDOS,
    ]);
    expect(canal.assertQueue).toHaveBeenCalledWith(REINTENTOS, {
      durable: true,
      arguments: {
        'x-queue-type': 'quorum',
        'x-dead-letter-strategy': 'at-least-once',
        'x-overflow': 'reject-publish',
      },
      messageTtl: 60_000,
      deadLetterExchange: '',
      deadLetterRoutingKey: EVENTOS,
    });
  });

  it('confirma solo después de procesar', async () => {
    let terminar = () => undefined as void;
    procesar.mockReturnValue(new Promise((resolver) => (terminar = resolver)));
    const canal = await iniciar();
    const recibido = mensaje(evento);
    canal.entregar(recibido);
    await avanzar();
    expect(procesar).toHaveBeenCalledOnce();
    expect(canal.ack).not.toHaveBeenCalled();
    terminar();
    await avanzar();
    expect(canal.ack).toHaveBeenCalledExactlyOnceWith(recibido);
    expect(canal.sendToQueue).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, 1],
    [1, 2],
    [4, 5],
    ['3', 1],
  ])('tras un fallo temporal con intento %s, guarda el reintento %i', async (actual, siguiente) => {
    procesar.mockRejectedValue(new Error('base caída'));
    const canal = await iniciar();
    const recibido = mensaje(evento, { 'x-notifications-intento': actual });
    canal.entregar(recibido);
    await avanzar();
    expect(canal.sendToQueue).toHaveBeenCalledExactlyOnceWith(
      REINTENTOS,
      recibido.content,
      expect.objectContaining({
        persistent: true,
        mandatory: true,
        messageId: evento.eventId,
        headers: { 'x-notifications-intento': siguiente },
      }),
      expect.any(Function),
    );
    expect(canal.ack).toHaveBeenCalledOnce();
  });

  it.each([
    ['REINTENTOS_AGOTADOS', evento, { 'x-notifications-intento': 5 }],
    ['EVENTO_INVALIDO', { ...evento, schemaVersion: 2 }, {}],
  ])('guarda en fallidos con el código %s', async (codigo, contenido, cabeceras) => {
    procesar.mockRejectedValue(new Error('base caída'));
    const canal = await iniciar();
    canal.entregar(mensaje(contenido, cabeceras));
    await avanzar();
    expect(canal.sendToQueue).toHaveBeenCalledExactlyOnceWith(
      FALLIDOS,
      expect.any(Buffer),
      expect.objectContaining({ headers: { 'x-notifications-codigo': codigo } }),
      expect.any(Function),
    );
    expect(canal.ack).toHaveBeenCalledOnce();
  });

  it.each([
    ['la rechaza', (_canal: CanalFalso, confirmar: Confirmar) => confirmar(new Error('nack'))],
    [
      'la devuelve sin destino',
      (canal: CanalFalso, confirmar: Confirmar) => {
        canal.emit('return');
        confirmar(null);
      },
    ],
  ])('no confirma el original si RabbitMQ %s', async (_caso, responder) => {
    procesar.mockRejectedValue(new Error('base caída'));
    const canal = await iniciar();
    canal.sendToQueue.mockImplementation((_cola, _cuerpo, _opciones, confirmar) =>
      responder(canal, confirmar),
    );
    canal.entregar(mensaje(evento));
    await avanzar();
    expect(canal.ack).not.toHaveBeenCalled();
    expect(conexion.close).toHaveBeenCalled();
  });

  it('se reconecta con esperas crecientes y sin mostrar la URL', async () => {
    conectar.mockRejectedValueOnce(new Error(URL)).mockRejectedValueOnce(new Error(URL));
    consumidor.onApplicationBootstrap();
    await avanzar();
    expect(conectar).toHaveBeenCalledTimes(1);
    await avanzar(1000);
    expect(conectar).toHaveBeenCalledTimes(2);
    await avanzar(1999);
    expect(conectar).toHaveBeenCalledTimes(2);
    await avanzar(1);
    expect(conectar).toHaveBeenCalledTimes(3);
    expect(conexion.canal.consume).toHaveBeenCalledOnce();
    expect(JSON.stringify(avisos.mock.calls)).not.toContain('secreto');
  });

  it.each([
    ['se cierra la conexión', (actual: ConexionFalsa) => actual.emit('close')],
    ['se cierra el canal', (actual: ConexionFalsa) => actual.canal.emit('close')],
    ['se cancela el consumo', (actual: ConexionFalsa) => actual.canal.entregar(null)],
  ])('vuelve a conectar si %s', async (_caso, cortar) => {
    await iniciar();
    const anterior = conexion;
    conexion = new ConexionFalsa();
    cortar(anterior);
    await avanzar(1000);
    expect(conectar).toHaveBeenCalledTimes(2);
    expect(conexion.canal.consume).toHaveBeenCalledOnce();
  });

  it('al detenerse espera al evento en curso y no se reconecta', async () => {
    let terminar = () => undefined as void;
    procesar.mockReturnValue(new Promise((resolver) => (terminar = resolver)));
    const canal = await iniciar();
    canal.entregar(mensaje(evento));
    await avanzar();
    const cierre = consumidor.onModuleDestroy();
    await avanzar();
    expect(conexion.close).not.toHaveBeenCalled();
    terminar();
    await cierre;
    expect(canal.ack).toHaveBeenCalledOnce();
    expect(canal.ack).toHaveBeenCalledBefore(canal.close);
    expect(canal.close).toHaveBeenCalledBefore(conexion.close);
    await avanzar(120_000);
    expect(conectar).toHaveBeenCalledOnce();
  });
});
