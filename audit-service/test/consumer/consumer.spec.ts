import { describe, expect, it, vi } from 'vitest';
import type { Channel } from 'amqplib';
import { AuditConsumerService } from '../../src/consumer/services/audit-consumer.service.js';
import type { EventStoreService } from '../../src/consumer/services/event-store.service.js';
import type {
  ConsumerSession,
  ConsumerTransportService,
} from '../../src/consumer/services/consumer-transport.service.js';
import {
  fingerprint,
  readMetadata,
  transferProperties,
} from '../../src/consumer/config/metadata.js';
import { configureConsumer } from '../../src/config/environment.js';
import { messageFixture } from './event-fixtures.js';
import { ObservabilityService } from '../../src/observability/observability.service.js';
function prepare(observability?: ObservabilityService) {
  const persistir = vi.fn().mockResolvedValue('INSERTADO');
  const publish = vi.fn().mockResolvedValue(undefined);
  const transport = {
    publish,
    open: vi.fn(),
    close: vi.fn(),
    invalidate: vi.fn(),
  };
  const session = { controller: new AbortController() } as ConsumerSession;
  const ack = vi.fn();
  const channel = { ack } as unknown as Channel;
  const consumerInstance = new AuditConsumerService(
    { process: persistir } as unknown as EventStoreService,
    transport as unknown as ConsumerTransportService,
    false,
    observability,
  );
  return {
    persistir,
    publish,
    transport,
    session,
    ack,
    channel,
    consumerInstance,
    message: messageFixture(),
  };
}
describe('Decisiones de consumo', () => {
  it('observa persistencia/duplicado y no declara traslado antes de confirmar el destino', async () => {
    const observability = new ObservabilityService({
      enabled: true,
      token: '',
    });
    const observar = vi.spyOn(observability, 'consumer');
    const p = prepare(observability);
    await p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      false,
    );
    expect(observar).toHaveBeenLastCalledWith(
      'insertado',
      expect.objectContaining({ eventId: p.message.properties.messageId }),
    );
    p.persistir.mockResolvedValueOnce('DUPLICADO');
    await p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      false,
    );
    expect(observar).toHaveBeenLastCalledWith('duplicado', expect.any(Object));
    observar.mockClear();
    p.persistir.mockRejectedValue(new Error('SQL'));
    p.publish.mockRejectedValueOnce(new Error('SIN_DESTINO'));
    await expect(
      p.consumerInstance.processDelivery(
        p.session,
        p.channel,
        p.message,
        false,
      ),
    ).rejects.toThrow('SIN_DESTINO');
    expect(observar).not.toHaveBeenCalled();
    await p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      false,
    );
    expect(observar).toHaveBeenLastCalledWith('retry', expect.any(Object));
  });
  it('no confirma mientras el commit está pendiente', async () => {
    const p = prepare();
    let resolveValue!: (result: string) => void;
    p.persistir.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveValue = resolve;
        }),
    );
    const pendiente = p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      false,
    );
    await Promise.resolve();
    expect(p.ack).not.toHaveBeenCalled();
    resolveValue('INSERTADO');
    await pendiente;
    expect(p.ack).toHaveBeenCalledWith(p.message, false);
    expect(p.publish).not.toHaveBeenCalled();
  });
  it.each(['DUPLICADO', 'CONFLICTO_EVENTO', 'CONFLICTO_VERSION'])(
    'resuelve %s',
    async (result) => {
      const p = prepare();
      p.persistir.mockResolvedValue(result);
      await p.consumerInstance.processDelivery(
        p.session,
        p.channel,
        p.message,
        false,
      );
      expect(p.ack).toHaveBeenCalledOnce();
      if (result === 'DUPLICADO') expect(p.publish).not.toHaveBeenCalled();
      else
        expect(p.publish).toHaveBeenCalledWith(
          p.session,
          'incident.failed',
          p.message.content,
          expect.objectContaining({
            headers: expect.objectContaining({ 'x-audit-codigo': result }),
          }),
        );
    },
  );
  it('traslada errores SQL a retry sin cambiar cuerpo/identidad', async () => {
    const p = prepare();
    p.persistir.mockRejectedValue(new Error('SQL'));
    await p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      false,
    );
    expect(p.publish).toHaveBeenCalledWith(
      p.session,
      'incident.retry',
      p.message.content,
      expect.objectContaining({
        messageId: p.message.properties.messageId,
        correlationId: p.message.properties.correlationId,
        headers: expect.objectContaining({
          'x-audit-intento': 1,
          'x-audit-reenvios': 0,
        }),
      }),
    );
    expect(p.ack).toHaveBeenCalledOnce();
  });
  it('conserva agotados y bytes inválidos en failed', async () => {
    const p = prepare();
    p.persistir.mockRejectedValue(new Error('SQL'));
    p.message.properties.headers = transferProperties(
      p.message,
      { attempt: 3, replays: 0, notBefore: 0 },
      'TRANSITORIO',
    ).headers;
    await p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      true,
    );
    expect(p.publish.mock.calls[0][1]).toBe('incident.failed');
    expect(p.publish.mock.calls[0][3].headers['x-audit-codigo']).toBe(
      'REINTENTOS_AGOTADOS',
    );
    p.message = messageFixture();
    p.message.content = Buffer.from([0xff]);
    await p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      false,
    );
    expect(p.publish.mock.calls[1][2]).toBe(p.message.content);
    expect(p.publish.mock.calls[1][3].headers['x-audit-codigo']).toBe(
      'CUERPO_INVALIDO',
    );
  });
  it('no retira el original si no acredita el traslado', async () => {
    const p = prepare();
    p.persistir.mockRejectedValue(new Error('SQL'));
    p.publish.mockRejectedValue(new Error('return'));
    await expect(
      p.consumerInstance.processDelivery(
        p.session,
        p.channel,
        p.message,
        false,
      ),
    ).rejects.toThrow('return');
    expect(p.ack).not.toHaveBeenCalled();
  });
  it('no usa un canal viejo si la sesión se pierde durante el commit', async () => {
    const p = prepare();
    p.persistir.mockImplementation(() => {
      p.session.controller.abort();
      return Promise.resolve('INSERTADO');
    });
    await p.consumerInstance.processDelivery(
      p.session,
      p.channel,
      p.message,
      false,
    );
    expect(p.ack).not.toHaveBeenCalled();
  });
  it('respeta no-antes y cancela espera sin procesar ni confirmar', async () => {
    vi.useFakeTimers();
    try {
      const p = prepare();
      p.message.properties.headers = transferProperties(
        p.message,
        { attempt: 1, replays: 0, notBefore: Date.now() + 1000 },
        'TRANSITORIO',
      ).headers;
      const pendiente = p.consumerInstance.processDelivery(
        p.session,
        p.channel,
        p.message,
        true,
      );
      await vi.advanceTimersByTimeAsync(999);
      expect(p.persistir).not.toHaveBeenCalled();
      p.session.controller.abort();
      await pendiente;
      expect(p.persistir).not.toHaveBeenCalled();
      expect(p.ack).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it('desactivado no abre conexiones y puede cerrarse', async () => {
    const p = prepare();
    p.consumerInstance.onApplicationBootstrap();
    await p.consumerInstance.onModuleDestroy();
    expect(p.transport.open).not.toHaveBeenCalled();
    expect(p.transport.close).toHaveBeenCalledOnce();
  });
  it('cancela ambos consumidores, acota SQL pendiente y no confirma un commit tardío', async () => {
    vi.useFakeTimers();
    try {
      const callbacks: ((
        message: ReturnType<typeof messageFixture>,
      ) => void)[] = [];
      const ack = vi.fn();
      const channel = () => ({
        consume: vi.fn((_cola, callback) => {
          callbacks.push(callback);
          return Promise.resolve({ consumerTag: 'prueba' });
        }),
        cancel: vi.fn().mockResolvedValue(undefined),
        ack,
      });
      const main = channel(),
        retry = channel();
      const controller = new AbortController();
      const session = {
        main,
        retries: retry,
        controller,
      } as unknown as ConsumerSession;
      let resolveValue!: (result: string) => void;
      const persistir = vi.fn(
        () =>
          new Promise((resolve) => {
            resolveValue = resolve;
          }),
      );
      const transport = {
        open: vi.fn().mockResolvedValue(session),
        invalidate: vi.fn(() => controller.abort()),
        close: vi.fn(() => controller.abort()),
      };
      const instance = new AuditConsumerService(
        { process: persistir } as unknown as EventStoreService,
        transport as unknown as ConsumerTransportService,
        true,
      );
      instance.onApplicationBootstrap();
      for (let index = 0; index < 6; index++) await Promise.resolve();
      expect(callbacks).toHaveLength(2);
      callbacks[0]!(messageFixture());
      const onClose = instance.onModuleDestroy();
      await vi.advanceTimersByTimeAsync(5000);
      await onClose;
      expect(main.cancel).toHaveBeenCalledOnce();
      expect(retry.cancel).toHaveBeenCalledOnce();
      expect(transport.close).toHaveBeenCalledOnce();
      resolveValue('INSERTADO');
      await Promise.resolve();
      expect(ack).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
  it('mantiene espera creciente tras desconexiones aunque logró registrar consumidores', async () => {
    vi.useFakeTimers();
    try {
      const sesiones: ConsumerSession[] = [];
      const channel = () => ({
        consume: vi.fn().mockResolvedValue({ consumerTag: 'prueba' }),
        cancel: vi.fn().mockResolvedValue(undefined),
      });
      const transport = {
        open: vi.fn(async () => {
          const session = {
            main: channel(),
            retries: channel(),
            controller: new AbortController(),
          } as unknown as ConsumerSession;
          sesiones.push(session);
          return session;
        }),
        invalidate: vi.fn((session: ConsumerSession) =>
          session.controller.abort(),
        ),
        close: vi.fn(() => {
          for (const session of sesiones) session.controller.abort();
        }),
      };
      const instance = new AuditConsumerService(
        {} as EventStoreService,
        transport as unknown as ConsumerTransportService,
        true,
      );
      const continuaciones = async () => {
        for (let index = 0; index < 8; index++) await Promise.resolve();
      };
      instance.onApplicationBootstrap();
      await continuaciones();
      sesiones[0]!.controller.abort();
      await continuaciones();
      await vi.advanceTimersByTimeAsync(1000);
      expect(transport.open).toHaveBeenCalledTimes(2);
      sesiones[1]!.controller.abort();
      await continuaciones();
      await vi.advanceTimersByTimeAsync(1999);
      expect(transport.open).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(transport.open).toHaveBeenCalledTimes(3);
      await instance.onModuleDestroy();
    } finally {
      vi.useRealTimers();
    }
  });
});
describe('Metadatos y configuración', () => {
  it('la huella conserva identidad y cuerpo pero no depende del intento', () => {
    const message = messageFixture();
    const id = fingerprint(message);
    message.properties.headers = transferProperties(
      message,
      { attempt: 2, replays: 0, notBefore: 0 },
      'TRANSITORIO',
    ).headers;
    expect(fingerprint(message)).toBe(id);
    message.content = Buffer.from('otro');
    expect(fingerprint(message)).not.toBe(id);
  });
  it.each([-1, 4, '1', null, 0.1])(
    'rechaza intento inválido %j en retry',
    (attempt) => {
      const message = messageFixture();
      message.properties.headers = {
        ...transferProperties(
          message,
          { attempt: 1, replays: 0, notBefore: 0 },
          'TRANSITORIO',
        ).headers,
        'x-audit-intento': attempt,
      };
      expect(() => readMetadata(message, true)).toThrow('METADATOS_INVALIDOS');
    },
  );
  it('rechaza huella falsa, espera excesiva y campos reservados desconocidos', () => {
    const message = messageFixture();
    message.properties.headers = transferProperties(
      message,
      { attempt: 1, replays: 0, notBefore: Date.now() + 60000 },
      'TRANSITORIO',
    ).headers;
    expect(() => readMetadata(message, true)).toThrow();
    message.properties.headers = { 'x-audit-failure-id': 'falso' };
    expect(() => readMetadata(message, false)).toThrow();
    message.properties.headers = { 'x-audit-extra': true };
    expect(() => readMetadata(message, false)).toThrow();
  });
  it('no copia TTL ni rutas CC/BCC o cabeceras arbitrarias al trasladar', () => {
    const message = messageFixture();
    message.properties.expiration = '1';
    message.properties.headers = { CC: ['otra'], secreto: 'valor' };
    const newValues = transferProperties(
      message,
      { attempt: 1, replays: 0, notBefore: 0 },
      'TRANSITORIO',
    );
    expect(newValues).not.toHaveProperty('expiration');
    expect(newValues.headers).not.toHaveProperty('CC');
    expect(newValues.headers).not.toHaveProperty('secreto');
  });
  it('valida activación y URL sin revelar secretos', () => {
    expect(configureConsumer({})).toEqual({ enabled: false, url: '' });
    expect(
      configureConsumer({
        AUDIT_CONSUMER_ENABLED: 'true',
        AUDIT_RABBITMQ_URL: 'amqp://audit:prueba@localhost/audit',
      }).url,
    ).toContain('heartbeat=10');
    expect(() => configureConsumer({ AUDIT_CONSUMER_ENABLED: '1' })).toThrow(
      'AUDIT_CONSUMER_ENABLED',
    );
    expect(() =>
      configureConsumer({
        AUDIT_CONSUMER_ENABLED: 'true',
        AUDIT_RABBITMQ_URL: 'secreto',
      }),
    ).toThrow('AUDIT_RABBITMQ_URL debe ser una URL AMQP válida.');
  });
});
