import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../../../src/persistence/prisma.service.js';
import { ReadinessController } from '../../../src/health/controllers/readiness.controller.js';

describe('Preparación de la base de auditoría', () => {
  afterEach(() => vi.useRealTimers());

  function prepare(checkAvailability: () => Promise<void>) {
    return new ReadinessController({ checkAvailability } as PrismaService);
  }

  it('devuelve ok si la base y la tabla están disponibles', async () => {
    const controller = prepare(vi.fn().mockResolvedValue(undefined));
    await expect(controller.getStatus()).resolves.toEqual({ status: 'ok' });
  });

  it('devuelve 503 sin revelar el error de persistencia', async () => {
    const controller = prepare(
      vi.fn().mockRejectedValue(new Error('credencial-prueba')),
    );
    try {
      await controller.getStatus();
      expect.fail('Debe rechazar la consulta de salud');
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getStatus()).toBe(503);
      expect((error as Error).message).toBe(
        'La base de auditoría no está preparada.',
      );
    }
  });

  it('limita la espera a dos segundos y limpia el temporizador', async () => {
    vi.useFakeTimers();
    const controller = prepare(() => new Promise(() => {}));
    const result = expect(controller.getStatus()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await vi.advanceTimersByTimeAsync(2000);
    await result;
    expect(vi.getTimerCount()).toBe(0);
  });
});
