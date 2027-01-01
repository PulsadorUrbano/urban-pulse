import { afterEach, describe, expect, it, vi } from 'vitest';
import { OutboxMetricasService } from '../../src/observabilidad/outbox-metricas.service.js';
import { ObservabilidadService } from '../../src/observabilidad/observabilidad.service.js';
const dobles = vi.hoisted(() => ({
  consultar: vi.fn(),
  cerrar: vi.fn().mockResolvedValue(undefined),
  crear: vi.fn(),
  adapter: vi.fn(),
}));
vi.mock('../../src/generated/prisma/client.js', () => ({
  PrismaClient: class {
    constructor(opciones: unknown) {
      dobles.crear(opciones);
    }
    $queryRaw = dobles.consultar;
    $disconnect = dobles.cerrar;
  },
}));
vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class {
    constructor(opciones: unknown) {
      dobles.adapter(opciones);
    }
  },
}));
afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});
describe('Muestreo SQL de pendientes', () => {
  it('cuenta todas las filas no publicadas con pool y tiempos acotados, sin conexión desactivado', async () => {
    vi.useFakeTimers();
    const apagado = new OutboxMetricasService(
      new ObservabilidadService({ habilitado: false, token: '' }),
      '',
    );
    apagado.onApplicationBootstrap();
    await apagado.onModuleDestroy();
    expect(dobles.crear).not.toHaveBeenCalled();
    dobles.consultar.mockResolvedValue([{ pendientes: 5n, antiguedad: 15 }]);
    const observabilidad = new ObservabilidadService({
      habilitado: true,
      token: '',
    });
    const servicio = new OutboxMetricasService(
      observabilidad,
      'postgresql://aislada',
    );
    servicio.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(0);
    const sql = dobles.consultar.mock.calls[0]![0].join('');
    expect(sql).toContain('"fechaPublicacion" IS NULL');
    expect(sql).not.toContain('"proximoIntentoPublicacion"');
    expect(dobles.adapter).toHaveBeenCalledWith(
      expect.objectContaining({
        max: 1,
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
        statement_timeout: 1000,
      }),
    );
    expect(await observabilidad.registro.metrics()).toContain(
      'outbox_pending{fuente="sql"} 5',
    );
    dobles.consultar.mockRejectedValue(new Error('secreto-centinela'));
    await vi.advanceTimersByTimeAsync(10000);
    expect(await observabilidad.registro.metrics()).not.toContain(
      'outbox_pending{',
    );
    await servicio.onModuleDestroy();
    expect(dobles.cerrar).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
