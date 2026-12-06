import type { ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SOURCE_KEYS } from '../../src/contracts/index.js';
import type { IngestionOrchestratorService } from '../../src/ingestion/ingestion-orchestrator.service.js';
import {
  IngestionSchedulerService,
  MAX_INTERVAL_MS,
} from '../../src/ingestion/ingestion-scheduler.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

function createConfigMock(
  values: Readonly<Record<string, string | undefined>>,
): ConfigService {
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('IngestionSchedulerService', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('respeta INGESTION_SCHEDULER_ENABLED=false sin consultar BD, crear intervalos ni lanzar catch-up', async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const prisma = {
      dataSource: { findMany },
    } as unknown as PrismaService;

    const runSource = vi.fn();
    const runOverdueSources = vi.fn().mockResolvedValue([]);
    const orchestrator = {
      runSource,
      runOverdueSources,
    } as unknown as IngestionOrchestratorService;

    const config = createConfigMock({
      INGESTION_SCHEDULER_ENABLED: 'false',
      INGESTION_STARTUP_CATCHUP: 'true',
    });

    const scheduler = new IngestionSchedulerService(
      prisma,
      orchestrator,
      config,
    );
    await scheduler.onModuleInit();

    expect(findMany).not.toHaveBeenCalled();
    expect(runOverdueSources).not.toHaveBeenCalled();
    expect(runSource).not.toHaveBeenCalled();
    expect(scheduler.getScheduledSourceKeys()).toEqual([]);

    scheduler.onModuleDestroy();
  });

  it('programa intervalos (con limite de 32 bits), lanza catch-up inicial y limpia timers en onModuleDestroy', async () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');

    const findMany = vi.fn().mockResolvedValue([
      {
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        enabled: true,
        refreshIntervalSeconds: 60,
      },
      {
        sourceKey: SOURCE_KEYS.MALAGA_NEIGHBOURHOODS,
        enabled: true,
        // Supera 2^31 - 1 ms (~24.8 dias) para comprobar el clamp.
        refreshIntervalSeconds: 3_000_000,
      },
    ]);
    const prisma = {
      dataSource: { findMany },
    } as unknown as PrismaService;

    const runSource = vi.fn().mockResolvedValue({
      sourceKey: SOURCE_KEYS.AEMET_WARNING,
      status: 'success',
    });
    const runOverdueSources = vi.fn().mockResolvedValue([]);
    const orchestrator = {
      runSource,
      runOverdueSources,
    } as unknown as IngestionOrchestratorService;

    const config = createConfigMock({
      INGESTION_SCHEDULER_ENABLED: 'true',
      INGESTION_STARTUP_CATCHUP: 'true',
    });

    const scheduler = new IngestionSchedulerService(
      prisma,
      orchestrator,
      config,
    );
    await scheduler.onModuleInit();

    expect(findMany).toHaveBeenCalledTimes(1);
    expect(scheduler.getScheduledSourceKeys()).toEqual([
      SOURCE_KEYS.AEMET_WARNING,
      SOURCE_KEYS.MALAGA_NEIGHBOURHOODS,
    ]);
    expect(setIntervalSpy).toHaveBeenCalledTimes(2);
    expect(setIntervalSpy).toHaveBeenNthCalledWith(
      1,
      expect.any(Function),
      60_000,
    );
    expect(setIntervalSpy).toHaveBeenNthCalledWith(
      2,
      expect.any(Function),
      MAX_INTERVAL_MS,
    );
    expect(runOverdueSources).toHaveBeenCalledTimes(1);

    // Avanzamos el reloj para disparar el intervalo de 60s.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runSource).toHaveBeenCalledWith(
      SOURCE_KEYS.AEMET_WARNING,
      'schedule',
    );

    scheduler.onModuleDestroy();
    expect(clearIntervalSpy).toHaveBeenCalledTimes(2);
    expect(scheduler.getScheduledSourceKeys()).toEqual([]);

    // Tras destruir el modulo no deben producirse nuevas ejecuciones programadas.
    runSource.mockClear();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(runSource).not.toHaveBeenCalled();
  });

  it('omite el catch-up inicial cuando INGESTION_STARTUP_CATCHUP=false pero mantiene los intervalos', async () => {
    vi.useFakeTimers();

    const findMany = vi.fn().mockResolvedValue([
      {
        sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
        enabled: true,
        refreshIntervalSeconds: 3600,
      },
    ]);
    const prisma = {
      dataSource: { findMany },
    } as unknown as PrismaService;

    const runSource = vi.fn().mockResolvedValue({
      sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
      status: 'success',
    });
    const runOverdueSources = vi.fn().mockResolvedValue([]);
    const orchestrator = {
      runSource,
      runOverdueSources,
    } as unknown as IngestionOrchestratorService;

    const config = createConfigMock({
      INGESTION_SCHEDULER_ENABLED: 'true',
      INGESTION_STARTUP_CATCHUP: 'false',
    });

    const scheduler = new IngestionSchedulerService(
      prisma,
      orchestrator,
      config,
    );
    await scheduler.onModuleInit();

    expect(scheduler.getScheduledSourceKeys()).toEqual([
      SOURCE_KEYS.AEMET_OBSERVATION,
    ]);
    expect(runOverdueSources).not.toHaveBeenCalled();

    scheduler.onModuleDestroy();
  });
});
