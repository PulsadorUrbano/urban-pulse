import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import type { PrismaService } from '../../../src/persistencia/prisma.service.js';
import { PreparacionController } from '../../../src/salud/controllers/preparacion.controller.js';

describe('Preparación de la base de auditoría', () => {
  afterEach(() => vi.useRealTimers());

  function preparar(comprobarDisponibilidad: () => Promise<void>) {
    return new PreparacionController({ comprobarDisponibilidad } as PrismaService);
  }

  it('devuelve ok si la base y la tabla están disponibles', async () => {
    const controlador = preparar(vi.fn().mockResolvedValue(undefined));
    await expect(controlador.consultar()).resolves.toEqual({ status: 'ok' });
  });

  it('devuelve 503 sin revelar el error de persistencia', async () => {
    const controlador = preparar(vi.fn().mockRejectedValue(new Error('credencial-prueba')));
    try {
      await controlador.consultar();
      expect.fail('Debe rechazar la consulta de salud');
    } catch (error) {
      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getStatus()).toBe(503);
      expect((error as Error).message).toBe('La base de auditoría no está preparada.');
    }
  });

  it('limita la espera a dos segundos y limpia el temporizador', async () => {
    vi.useFakeTimers();
    const controlador = preparar(() => new Promise(() => {}));
    const resultado = expect(controlador.consultar()).rejects.toBeInstanceOf(ServiceUnavailableException);
    await vi.advanceTimersByTimeAsync(2000);
    await resultado;
    expect(vi.getTimerCount()).toBe(0);
  });
});
