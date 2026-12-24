import 'reflect-metadata';
import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';
import { SaludController } from '../../src/salud/salud.controller.js';

function preparar(comprobarDisponibilidad: () => Promise<void>) {
  return new SaludController({ comprobarDisponibilidad } as PrismaService);
}

describe('Salud del servicio', () => {
  it('responde sin consultar la base', () => {
    const comprobar = vi.fn();
    expect(preparar(comprobar).consultar()).toEqual({ status: 'ok' });
    expect(comprobar).not.toHaveBeenCalled();
  });

  it('está preparado si la base responde', async () => {
    await expect(
      preparar(vi.fn().mockResolvedValue(undefined)).consultarPreparacion(),
    ).resolves.toEqual({ status: 'ok' });
  });

  it('devuelve 503 sin revelar el error de la base', async () => {
    const consulta = preparar(
      vi.fn().mockRejectedValue(new Error('credencial-prueba')),
    ).consultarPreparacion();
    await expect(consulta).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(consulta).rejects.toThrow('La base de notificaciones no está preparada.');
  });
});
