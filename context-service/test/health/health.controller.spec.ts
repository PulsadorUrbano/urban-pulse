import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HealthController } from '../../src/health/health.controller.js';
import { HealthService } from '../../src/health/health.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

describe('HealthController', () => {
  it('devuelve status ok cuando context-db responde a SELECT 1', async () => {
    const prismaMock = {
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    } as unknown as PrismaService;

    const service = new HealthService(prismaMock);
    const controller = new HealthController(service);

    const result = await controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.database).toBe('up');
    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
  });

  it('lanza 503 ServiceUnavailableException cuando context-db no responde', async () => {
    const prismaMock = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('connection refused')),
    } as unknown as PrismaService;

    const service = new HealthService(prismaMock);
    const controller = new HealthController(service);

    await expect(controller.getHealth()).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
