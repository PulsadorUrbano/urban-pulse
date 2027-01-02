import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConsumerTransportService } from '../../src/consumer/services/consumer-transport.service.js';

const connection = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('amqplib', () => ({ connect: connection.open }));

function canalPrueba() {
  return Object.assign(new EventEmitter(), {
    assertExchange: vi.fn(),
    assertQueue: vi.fn(),
    bindQueue: vi.fn(),
    prefetch: vi.fn(),
    publish: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined),
  });
}
describe('Transporte confirmado del consumidor', () => {
  beforeEach(() => vi.clearAllMocks());
  async function prepare() {
    const main = canalPrueba();
    const retry = canalPrueba();
    const publication = canalPrueba();
    const broker = Object.assign(new EventEmitter(), {
      createChannel: vi
        .fn()
        .mockResolvedValueOnce(main)
        .mockResolvedValueOnce(retry),
      createConfirmChannel: vi.fn().mockResolvedValue(publication),
      close: vi.fn().mockResolvedValue(undefined),
    });
    connection.open.mockResolvedValue(broker);
    const transport = new ConsumerTransportService('amqp://localhost/audit');
    const session = await transport.open();
    return { transport, session, main, retry, publication, broker };
  }
  it('declara colas compatibles y limita cada consumidor antes de consumir', async () => {
    const p = await prepare();
    expect(p.main.assertQueue).toHaveBeenCalledTimes(3);
    expect(p.main.assertQueue.mock.calls[0]).toEqual([
      'urbanpulse.audit.events',
      {
        durable: true,
        exclusive: false,
        autoDelete: false,
        arguments: { 'x-queue-type': 'classic' },
      },
    ]);
    expect(p.main.prefetch).toHaveBeenCalledWith(1);
    expect(p.retry.prefetch).toHaveBeenCalledWith(1);
    p.transport.close();
  });
  it.each(['return', 'nack', 'close', 'throw'])(
    'no acredita traslado ante %s',
    async (failure) => {
      const p = await prepare();
      p.publication.publish.mockImplementation((_e, _k, _b, _p, confirm) => {
        if (failure === 'return') {
          p.publication.emit('return', {});
          confirm(null);
        }
        if (failure === 'nack') confirm(new Error('nack'));
        if (failure === 'close') p.broker.emit('close');
        if (failure === 'throw') throw new Error('cerrado');
        return true;
      });
      await expect(
        p.transport.publish(
          p.session,
          'incident.failed',
          Buffer.from('original'),
          {},
        ),
      ).rejects.toThrow();
      expect(p.session.controller.signal.aborted).toBe(true);
      p.transport.close();
    },
  );
  it('espera drain y serializa dos envíos, sin republicar el primero', async () => {
    const p = await prepare();
    let confirm!: (error: unknown) => void;
    p.publication.publish.mockImplementation((_e, _k, _b, _p, callback) => {
      confirm = callback;
      return false;
    });
    const firstValue = p.transport.publish(
      p.session,
      'incident.retry',
      Buffer.from('uno'),
      {},
    );
    const second = p.transport.publish(
      p.session,
      'incident.failed',
      Buffer.from('dos'),
      {},
    );
    await Promise.resolve();
    confirm(null);
    await Promise.resolve();
    expect(p.publication.publish).toHaveBeenCalledOnce();
    p.publication.emit('drain');
    await firstValue;
    await Promise.resolve();
    expect(p.publication.publish).toHaveBeenCalledTimes(2);
    confirm(null);
    p.publication.emit('drain');
    await second;
    p.transport.close();
  });
  it('acota confirmación y limpia listeners', async () => {
    vi.useFakeTimers();
    try {
      const p = await prepare();
      p.publication.publish.mockReturnValue(true);
      const pendiente = p.transport.publish(
        p.session,
        'incident.failed',
        Buffer.from('uno'),
        {},
      );
      const rechazo = expect(pendiente).rejects.toThrow(
        'CONFIRMACION_INCIERTA',
      );
      await vi.advanceTimersByTimeAsync(5000);
      await rechazo;
      expect(p.publication.listenerCount('return')).toBe(0);
      p.transport.close();
    } finally {
      vi.useRealTimers();
    }
  });
  it('cierra una apertura que termina después de ser cancelada', async () => {
    let resolveValue!: (connection: unknown) => void;
    connection.open.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveValue = resolve;
        }),
    );
    const transport = new ConsumerTransportService('amqp://localhost/audit');
    const pendiente = transport.open();
    const rechazado = expect(pendiente).rejects.toThrow('CONEXION');
    transport.close();
    await rechazado;
    const late = Object.assign(new EventEmitter(), {
      close: vi.fn().mockResolvedValue(undefined),
    });
    resolveValue(late);
    await Promise.resolve();
    await Promise.resolve();
    expect(late.close).toHaveBeenCalledOnce();
  });
  it('espera close-ok del canal de ack antes de cortar el socket de la CLI', async () => {
    const p = await prepare();
    let finalize!: () => void;
    p.main.close.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finalize = resolve;
        }),
    );
    const onClose = p.transport.closeGracefully();
    await Promise.resolve();
    expect(p.session.controller.signal.aborted).toBe(false);
    expect(p.broker.close).not.toHaveBeenCalled();
    finalize();
    await onClose;
    expect(p.retry.close).toHaveBeenCalledOnce();
    expect(p.publication.close).toHaveBeenCalledOnce();
    expect(p.session.controller.signal.aborted).toBe(true);
  });
});
