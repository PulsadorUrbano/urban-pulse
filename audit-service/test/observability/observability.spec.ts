import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { register } from 'prom-client';
import { EventEmitter } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { configureMetrics } from '../../src/observability/config.js';
import { ObservabilityService } from '../../src/observability/observability.service.js';
import { MetricsController } from '../../src/observability/metrics.controller.js';
import { QueriesMiddleware } from '../../src/observability/queries.middleware.js';
import { SamplingService } from '../../src/observability/sampling.service.js';

const token = Buffer.alloc(32, 7).toString('base64url');
const id = '11111111-1111-4111-8111-111111111111';
function create(enabled = true) {
  return new ObservabilityService({ enabled, token });
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('Configuración y exportación privada', () => {
  it('desactivada no exige secretos y rechaza activación ambigua', () => {
    expect(configureMetrics({ AUDIT_METRICS_TOKEN: 'ignorado' })).toEqual({
      enabled: false,
      token: '',
    });
    expect(() => configureMetrics({ AUDIT_METRICS_ENABLED: '1' })).toThrow(
      'AUDIT_METRICS_ENABLED',
    );
  });
  it('exige secreto canónico e independiente sin incluirlo en errores', () => {
    expect(
      configureMetrics({
        AUDIT_METRICS_ENABLED: 'true',
        AUDIT_METRICS_TOKEN: token,
      }),
    ).toEqual({ enabled: true, token });
    for (const value of ['', 'secreto-centinela', token.slice(0, -1) + 'z']) {
      expect(() =>
        configureMetrics({
          AUDIT_METRICS_ENABLED: 'true',
          AUDIT_METRICS_TOKEN: value,
        }),
      ).toThrow('AUDIT_METRICS_TOKEN');
    }
    for (const key of [
      'JWT_SECRET',
      'AUDIT_INTERNAL_TOKEN',
      'AUDIT_CURSOR_SECRET',
      'NOTIFICATIONS_INTERNAL_TOKEN',
    ]) {
      expect(() =>
        configureMetrics({
          AUDIT_METRICS_ENABLED: 'true',
          AUDIT_METRICS_TOKEN: token,
          [key]: token,
        }),
      ).toThrow('independiente');
    }
  });
  it('admite un token de notificaciones distinto y mantiene secretos fuera del error', () => {
    expect(
      configureMetrics({
        AUDIT_METRICS_ENABLED: 'true',
        AUDIT_METRICS_TOKEN: token,
        NOTIFICATIONS_INTERNAL_TOKEN: Buffer.alloc(32, 8).toString('base64url'),
      }),
    ).toEqual({ enabled: true, token });
    expect(() =>
      configureMetrics({
        AUDIT_METRICS_ENABLED: 'true',
        AUDIT_METRICS_TOKEN: token,
        NOTIFICATIONS_INTERNAL_TOKEN: token,
      }),
    ).toThrow(
      new Error(
        'AUDIT_METRICS_TOKEN debe ser independiente de los otros secretos.',
      ),
    );
    expect(
      configureMetrics({
        AUDIT_METRICS_ENABLED: 'false',
        AUDIT_METRICS_TOKEN: token,
        NOTIFICATIONS_INTERNAL_TOKEN: token,
      }),
    ).toEqual({ enabled: false, token: '' });
  });
  it.each(['ausente', 'incorrecto', 'duplicado', 'jwt'])(
    'rechaza Bearer %s sin cuerpo de métricas',
    async (caso) => {
      const controller = new MetricsController(create());
      const authorization =
        caso === 'incorrecto'
          ? 'Bearer incorrecto'
          : caso === 'jwt'
            ? 'Bearer cabecera.cuerpo.firma'
            : 'Bearer ' + token;
      const rawHeaders =
        caso === 'ausente'
          ? []
          : caso === 'duplicado'
            ? ['Authorization', authorization, 'authorization', authorization]
            : ['Authorization', authorization];
      const response = { setHeader: vi.fn(), end: vi.fn(), statusCode: 200 };
      await controller.getStatus(
        { headers: { authorization }, rawHeaders } as IncomingMessage,
        response as unknown as ServerResponse,
      );
      expect(response.statusCode).toBe(401);
      expect(response.end).toHaveBeenCalledWith();
      expect(response.setHeader).toHaveBeenCalledWith(
        'Cache-Control',
        'no-store',
      );
    },
  );
  it('exporta el registro privado con formato Prometheus y transforma fallo en 503', async () => {
    const service = create();
    const controller = new MetricsController(service);
    const request = {
      headers: { authorization: 'Bearer ' + token },
      rawHeaders: ['Authorization', 'Bearer ' + token],
    } as IncomingMessage;
    const response = { setHeader: vi.fn(), end: vi.fn(), statusCode: 200 };
    service.sampleSql(4, 8);
    await controller.getStatus(request, response as unknown as ServerResponse);
    expect(response.end).toHaveBeenCalledWith(
      expect.stringContaining(
        'urbanpulse_audit_outbox_pending{fuente="sql"} 4',
      ),
    );
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      expect.stringContaining('text/plain'),
    );
    vi.spyOn(service.registry, 'metrics').mockRejectedValue(
      new Error('secreto-centinela'),
    );
    await controller.getStatus(request, response as unknown as ServerResponse);
    expect(response.statusCode).toBe(503);
    expect(response.end).toHaveBeenLastCalledWith();
  });
});

describe('Resultados, privacidad y estado de las fuentes', () => {
  it('no contamina el registro global ni comparte contadores entre aplicaciones', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const firstValue = create();
    const second = create();
    firstValue.publication('confirmado', { eventId: id });
    expect(await firstValue.registry.metrics()).toContain(
      'resultado="confirmado"} 1',
    );
    expect(await second.registry.metrics()).not.toContain(
      'resultado="confirmado"} 1',
    );
    expect(await register.metrics()).not.toContain('urbanpulse_audit_');
  });
  it('solo registra IDs válidos, sin cuerpos o etiquetas de entidad', async () => {
    const log = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const service = create();
    service.publication('fallo', {
      eventId: id,
      correlationId: id,
      actorId: 'privado',
      reason: 'secreto-centinela',
      token,
    });
    service.consumer('failed', {
      eventId: 'secreto-centinela',
      correlationId: 'secreto-centinela',
    });
    expect(JSON.parse(log.mock.calls[0]![0] as string)).toEqual({
      etapa: 'publicacion',
      resultado: 'fallo',
      eventId: id,
      correlationId: id,
    });
    expect(log.mock.calls.flat().join('')).not.toContain('secreto-centinela');
    expect(log.mock.calls.flat().join('')).not.toContain(token);
    const textValue = await service.registry.metrics();
    expect(textValue).not.toContain(id);
    expect(textValue).not.toContain(token);
    expect(textValue).toContain('resultado="fallo"');
  });
  it('un fallo del logger no se propaga al productor o consumidor', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {
      throw new Error('LOG_NO_DISPONIBLE');
    });
    const service = create();
    expect(() => service.publication('confirmado', {})).not.toThrow();
    expect(() => service.consumer('insertado')).not.toThrow();
    expect(() => service.query('listado', '503', 1, id)).not.toThrow();
    const textValue = await service.registry.metrics();
    expect(textValue).toContain('resultado="confirmado"} 1');
    expect(textValue).toContain('ruta="listado",estado="503"} 1');
  });
  it('desactivado conserva logs seguros pero no incrementa series', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const service = create(false);
    service.consumer('insertado');
    expect(await service.registry.metrics()).not.toContain(
      'resultado="insertado"',
    );
  });
  it('retira gauges tras fallo, conserva fecha anterior y recupera ceros reales', async () => {
    const service = create();
    service.initializeSource('sql');
    service.initializeSource('amqp');
    service.sampleSql(2, 10);
    service.sampleQueues({ events: 3, retry: 1, failed: 2 });
    expect(await service.registry.metrics()).toContain('cola="failed"} 2');
    service.failSource('sql');
    service.failSource('amqp');
    const failed = await service.registry.metrics();
    expect(failed).toContain(
      'urbanpulse_audit_collection_success{fuente="sql"} 0',
    );
    expect(failed).not.toContain('urbanpulse_audit_outbox_pending{');
    expect(failed).not.toContain('urbanpulse_audit_queue_ready{');
    expect(failed).not.toContain(
      'urbanpulse_audit_collection_timestamp_seconds{fuente="sql"} 0',
    );
    service.sampleSql(0, 0);
    service.sampleQueues({ events: 0, retry: 0, failed: 0 });
    expect(await service.registry.metrics()).toContain(
      'urbanpulse_audit_outbox_pending{fuente="sql"} 0',
    );
    expect(() => service.sampleSql(-1, 0)).toThrow('MUESTRA_INVALIDA');
    expect(() =>
      service.sampleQueues({ events: NaN, retry: 0, failed: 0 }),
    ).toThrow('MUESTRA_INVALIDA');
  });
});

describe('Consultas HTTP completas, incluidas denegaciones y abortos', () => {
  it.each([200, 400, 401, 403, 404, 503])(
    'mide estado %s sin URL ni filtros y una sola vez',
    async (statusValue) => {
      const service = create();
      const log = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      const response = Object.assign(new EventEmitter(), {
        writableFinished: true,
        statusCode: statusValue,
      });
      new QueriesMiddleware(service).use(
        {
          method: 'GET',
          url: '/internal/audit/events?actorId=secreto-centinela',
        } as IncomingMessage,
        response as unknown as ServerResponse,
        () => undefined,
      );
      response.emit('finish');
      response.emit('close');
      expect(await service.registry.metrics()).toContain(
        `urbanpulse_audit_query_total{ruta="listado",estado="${statusValue}"} 1`,
      );
      expect(log).toHaveBeenCalledOnce();
      expect(log.mock.calls.flat().join('')).not.toContain('secreto-centinela');
      expect(response.listenerCount('close')).toBe(0);
    },
  );
  it('cuenta aborto y omite rutas ajenas', async () => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const service = create();
    const middleware = new QueriesMiddleware(service);
    const response = Object.assign(new EventEmitter(), {
      writableFinished: false,
      statusCode: 200,
    });
    middleware.use(
      { method: 'GET', url: '/internal/audit/events/' + id } as IncomingMessage,
      response as unknown as ServerResponse,
      () => undefined,
    );
    response.emit('close');
    expect(await service.registry.metrics()).toContain(
      'ruta="detalle",estado="abortada"',
    );
    middleware.use(
      { method: 'GET', url: '/internal/metrics' } as IncomingMessage,
      response as unknown as ServerResponse,
      () => undefined,
    );
    expect(response.listenerCount('finish')).toBe(0);
  });
});

describe('Muestreo separado del scrape', () => {
  it('no solapa, respeta espera, captura fallos y cierra sin tareas tardías', async () => {
    vi.useFakeTimers();
    const service = create();
    let resolveValue!: () => void;
    const collect = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveValue = resolve;
          }),
      )
      .mockRejectedValue(new Error('SQL'));
    const close = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    class Probe extends SamplingService {
      protected collect = collect;
      protected close = close;
    }
    const sampling = new Probe(service, 'sql');
    sampling.onApplicationBootstrap();
    sampling.onApplicationBootstrap();
    await vi.advanceTimersByTimeAsync(20000);
    expect(collect).toHaveBeenCalledOnce();
    resolveValue();
    await vi.advanceTimersByTimeAsync(10000);
    expect(collect).toHaveBeenCalledTimes(2);
    expect(await service.registry.metrics()).toContain(
      'collection_success{fuente="sql"} 0',
    );
    await sampling.onModuleDestroy();
    await vi.advanceTimersByTimeAsync(30000);
    expect(close).toHaveBeenCalledOnce();
    expect(collect).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('desactivado nunca recoge ni programa', async () => {
    vi.useFakeTimers();
    const collect = vi.fn<() => Promise<void>>();
    class Probe extends SamplingService {
      protected collect = collect;
      protected async close() {}
    }
    const sampling = new Probe(create(false), 'sql');
    sampling.onApplicationBootstrap();
    await sampling.onModuleDestroy();
    expect(collect).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
