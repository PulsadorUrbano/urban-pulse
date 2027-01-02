import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueueMetricsService } from '../../src/observability/queue-metrics.service.js';
import { ObservabilityService } from '../../src/observability/observability.service.js';
const conectar = vi.hoisted(() => vi.fn());
vi.mock('amqplib', () => ({ connect: conectar }));
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});
function prepare() {
  const channel = Object.assign(new EventEmitter(), {
    checkQueue: vi.fn().mockResolvedValue({ messageCount: 3 }),
    close: vi.fn().mockResolvedValue(undefined),
  });
  const connection = Object.assign(new EventEmitter(), {
    createChannel: vi.fn().mockResolvedValue(channel),
    close: vi.fn().mockResolvedValue(undefined),
  });
  conectar.mockResolvedValue(connection);
  const observability = new ObservabilityService({
    enabled: true,
    token: '',
  });
  return {
    channel,
    connection,
    observability,
    service: new QueueMetricsService(observability, 'amqp://aislada/audit'),
  };
}
describe('Inspección pasiva de colas', () => {
  it('solo consulta ready de las tres colas, cierra y retira muestras si falta una', async () => {
    vi.useFakeTimers();
    const p = prepare();
    p.service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    expect(p.channel.checkQueue.mock.calls.map((call) => call[0])).toEqual([
      'urbanpulse.audit.events',
      'urbanpulse.audit.retry',
      'urbanpulse.audit.failed',
    ]);
    expect(await p.observability.registry.metrics()).toContain(
      'queue_ready{cola="failed"} 3',
    );
    expect(p.connection.close).toHaveBeenCalled();
    p.channel.checkQueue.mockRejectedValue(new Error('COLA_AUSENTE'));
    await vi.advanceTimersByTimeAsync(10000);
    expect(await p.observability.registry.metrics()).not.toContain(
      'queue_ready{',
    );
    await p.service.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('cancela una apertura pendiente y cierra también la conexión tardía', async () => {
    vi.useFakeTimers();
    const p = prepare();
    let open!: (value: typeof p.connection) => void;
    conectar.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          open = resolve;
        }),
    );
    p.service.onApplicationBootstrap();
    const señal = conectar.mock.calls[0]![1].signal as AbortSignal;
    await p.service.onModuleDestroy();
    expect(señal.aborted).toBe(true);
    open(p.connection);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.connection.close).toHaveBeenCalled();
    expect(p.channel.checkQueue).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('timeout cancela inspección sin respuesta y puede muestrear después', async () => {
    vi.useFakeTimers();
    const p = prepare();
    p.channel.checkQueue.mockImplementationOnce(
      () => new Promise(() => undefined),
    );
    p.service.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(2000);
    expect(await p.observability.registry.metrics()).toContain(
      'collection_success{fuente="amqp"} 0',
    );
    await vi.advanceTimersByTimeAsync(10000);
    expect(await p.observability.registry.metrics()).toContain(
      'queue_ready{cola="events"} 3',
    );
    await p.service.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
