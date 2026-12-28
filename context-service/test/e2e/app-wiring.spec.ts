import 'reflect-metadata';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { ContextController, ContextService } from '../../src/context/index.js';
import { ALL_SOURCE_KEYS } from '../../src/contracts/index.js';
import { HealthController } from '../../src/health/health.controller.js';
import {
  IngestionOrchestratorService,
  IngestionSchedulerService,
} from '../../src/ingestion/index.js';
import { DbSyncService } from '../../src/prisma/db-sync.service.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

describe('AppModule wiring', () => {
  let moduleRef: TestingModule | null = null;
  let originalSchedulerEnabled: string | undefined;
  let originalDbSync: string | undefined;

  beforeEach(() => {
    originalSchedulerEnabled = process.env['INGESTION_SCHEDULER_ENABLED'];
    originalDbSync = process.env['DB_SYNC'];
    process.env['INGESTION_SCHEDULER_ENABLED'] = 'false';
    process.env['DB_SYNC'] = '';
  });

  afterEach(async () => {
    if (moduleRef !== null) {
      await moduleRef.close();
      moduleRef = null;
    }

    if (originalSchedulerEnabled === undefined) {
      delete process.env['INGESTION_SCHEDULER_ENABLED'];
    } else {
      process.env['INGESTION_SCHEDULER_ENABLED'] = originalSchedulerEnabled;
    }

    if (originalDbSync === undefined) {
      delete process.env['DB_SYNC'];
    } else {
      process.env['DB_SYNC'] = originalDbSync;
    }
  });

  it('registra los 11 handlers canonicos de ALL_SOURCE_KEYS en IngestionOrchestratorService al inicializar AppModule', async () => {
    const prismaMock = {
      $connect: vi.fn().mockResolvedValue(undefined),
      $disconnect: vi.fn().mockResolvedValue(undefined),
      $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
      dataSource: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;

    const dbSyncMock = {
      onModuleInit: vi.fn().mockResolvedValue(undefined),
    };

    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(DbSyncService)
      .useValue(dbSyncMock)
      .compile();

    await moduleRef.init();

    const orchestrator = moduleRef.get(IngestionOrchestratorService);
    const scheduler = moduleRef.get(IngestionSchedulerService);
    const contextController = moduleRef.get(ContextController);
    const contextService = moduleRef.get(ContextService);
    const healthController = moduleRef.get(HealthController);

    const registeredKeys = [...orchestrator.getRegisteredSourceKeys()].sort();
    const expectedKeys = [...ALL_SOURCE_KEYS].sort();

    expect(registeredKeys).toHaveLength(11);
    expect(registeredKeys).toEqual(expectedKeys);
    for (const sourceKey of ALL_SOURCE_KEYS) {
      expect(orchestrator.hasHandler(sourceKey)).toBe(true);
    }

    expect(scheduler.getScheduledSourceKeys()).toEqual([]);
    expect(contextController).toBeDefined();
    expect(contextService).toBeDefined();
    expect(healthController).toBeDefined();
  });
});
