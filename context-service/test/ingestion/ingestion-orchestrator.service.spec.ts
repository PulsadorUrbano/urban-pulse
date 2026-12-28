import { describe, expect, it, vi } from 'vitest';
import {
  computeSourceStaleness,
  SOURCE_KEYS,
  type SourceHandlerResult,
  type SourceIngestionHandler,
  type SourceKey,
} from '../../src/contracts/index.js';
import {
  HttpDownloadError,
  HttpDownloadService,
} from '../../src/ingestion/http-download.service.js';
import { IngestionOrchestratorService } from '../../src/ingestion/ingestion-orchestrator.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';

interface MockDataSourceRow {
  sourceKey: string;
  provider: string;
  name: string;
  datasetUrl: string;
  attribution: string;
  license: string;
  refreshIntervalSeconds: number | null;
  enabled: boolean;
  lastStatus: string | null;
  lastSuccessAt: Date | null;
  lastDataAsOf: Date | null;
  lastContentHash: string | null;
  lastError: string | null;
}

interface MockIngestionRunRow {
  id: string;
  sourceKey: string;
  trigger: string;
  status: string;
  startedAt: Date;
  finishedAt: Date | null;
  durationMs: number | null;
  httpStatus: number | null;
  attempts: number;
  contentHash: string | null;
  recordsRead: number;
  recordsWritten: number;
  dataAsOf: Date | null;
  errorMessage: string | null;
}

function createSourceRow(
  overrides: Partial<MockDataSourceRow> & { sourceKey: SourceKey },
): MockDataSourceRow {
  return {
    provider: 'malaga_open_data',
    name: `Fuente ${overrides.sourceKey}`,
    datasetUrl: `https://example.test/${overrides.sourceKey}.geojson`,
    attribution: 'Ayuntamiento de Malaga',
    license: 'CC BY 4.0',
    refreshIntervalSeconds: 3600,
    enabled: true,
    lastStatus: null,
    lastSuccessAt: null,
    lastDataAsOf: null,
    lastContentHash: null,
    lastError: null,
    ...overrides,
  };
}

function createInMemoryPrisma(initialSources: readonly MockDataSourceRow[]) {
  const sources = new Map<string, MockDataSourceRow>();
  for (const row of initialSources) {
    sources.set(row.sourceKey, { ...row });
  }
  const runs: MockIngestionRunRow[] = [];
  let runSeq = 0;

  const findUnique = vi.fn(
    async ({ where }: { where: { sourceKey: string } }) => {
      const row = sources.get(where.sourceKey);
      return row ? { ...row } : null;
    },
  );

  const findMany = vi.fn(
    async ({
      where,
    }: {
      where?: {
        enabled?: boolean;
        refreshIntervalSeconds?: { not: null };
      };
    }) => {
      return Array.from(sources.values())
        .filter((row) => {
          if (where?.enabled !== undefined && row.enabled !== where.enabled) {
            return false;
          }
          if (
            where?.refreshIntervalSeconds?.not === null &&
            row.refreshIntervalSeconds === null
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => a.sourceKey.localeCompare(b.sourceKey))
        .map((row) => ({ ...row }));
    },
  );

  const updateDataSource = vi.fn(
    async ({
      where,
      data,
    }: {
      where: { sourceKey: string };
      data: Partial<MockDataSourceRow>;
    }) => {
      const current = sources.get(where.sourceKey);
      if (!current) {
        throw new Error(`Fuente inexistente: ${where.sourceKey}`);
      }
      const updated: MockDataSourceRow = {
        ...current,
        ...data,
      };
      sources.set(where.sourceKey, updated);
      return { ...updated };
    },
  );

  const createRun = vi.fn(
    async ({
      data,
    }: {
      data: {
        sourceKey: string;
        trigger: string;
        status: string;
        startedAt: Date;
      };
    }) => {
      runSeq += 1;
      const run: MockIngestionRunRow = {
        id: `run-${runSeq}`,
        sourceKey: data.sourceKey,
        trigger: data.trigger,
        status: data.status,
        startedAt: data.startedAt,
        finishedAt: null,
        durationMs: null,
        httpStatus: null,
        attempts: 1,
        contentHash: null,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf: null,
        errorMessage: null,
      };
      runs.push(run);
      return { ...run };
    },
  );

  const updateRun = vi.fn(
    async ({
      where,
      data,
    }: {
      where: { id: string };
      data: Partial<MockIngestionRunRow>;
    }) => {
      const index = runs.findIndex((item) => item.id === where.id);
      if (index === -1) {
        throw new Error(`Ejecucion inexistente: ${where.id}`);
      }
      runs[index] = {
        ...runs[index],
        ...data,
      };
      return { ...runs[index] };
    },
  );

  const prisma = {
    dataSource: {
      findUnique,
      findMany,
      update: updateDataSource,
    },
    ingestionRun: {
      create: createRun,
      update: updateRun,
    },
  } as unknown as PrismaService;

  return {
    prisma,
    sources,
    runs,
    spies: {
      findUnique,
      findMany,
      updateDataSource,
      createRun,
      updateRun,
    },
  };
}

describe('IngestionOrchestratorService', () => {
  const httpService = new HttpDownloadService();

  it('ejecuta flujo success actualizando ingestion_run y data_source', async () => {
    const sourceKey = SOURCE_KEYS.MALAGA_CONTAINERS_RSU;
    const dataAsOf = new Date('2026-12-06T09:00:00.000Z');
    const store = createInMemoryPrisma([
      createSourceRow({
        sourceKey,
        lastError: 'error previo',
      }),
    ]);

    const handler: SourceIngestionHandler = {
      sourceKey,
      ingest: vi.fn(async (): Promise<SourceHandlerResult> => ({
        status: 'success',
        httpStatus: 200,
        attempts: 2,
        contentHash: 'hash-nuevo-123',
        recordsRead: 120,
        recordsWritten: 118,
        dataAsOf,
      })),
    };

    const orchestrator = new IngestionOrchestratorService(
      store.prisma,
      httpService,
      [handler],
    );

    expect(orchestrator.getRegisteredSourceKeys()).toEqual([sourceKey]);

    const summary = await orchestrator.runSource(sourceKey, 'manual');

    expect(summary.status).toBe('success');
    expect(summary.runId).toBe('run-1');
    expect(summary.httpStatus).toBe(200);
    expect(summary.attempts).toBe(2);
    expect(summary.recordsRead).toBe(120);
    expect(summary.recordsWritten).toBe(118);
    expect(summary.dataAsOf).toEqual(dataAsOf);
    expect(summary.errorMessage).toBeNull();

    expect(store.runs).toHaveLength(1);
    expect(store.runs[0]).toMatchObject({
      sourceKey,
      trigger: 'manual',
      status: 'success',
      httpStatus: 200,
      attempts: 2,
      contentHash: 'hash-nuevo-123',
      recordsRead: 120,
      recordsWritten: 118,
      dataAsOf,
    });
    expect(store.runs[0]?.finishedAt).toBeInstanceOf(Date);

    const updatedSource = store.sources.get(sourceKey);
    expect(updatedSource?.lastStatus).toBe('success');
    expect(updatedSource?.lastSuccessAt).toBeInstanceOf(Date);
    expect(updatedSource?.lastDataAsOf).toEqual(dataAsOf);
    expect(updatedSource?.lastContentHash).toBe('hash-nuevo-123');
    expect(updatedSource?.lastError).toBeNull();
  });

  it('ejecuta flujo skipped preservando lastContentHash y lastDataAsOf real mientras actualiza lastSuccessAt', async () => {
    const sourceKey = SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS;
    const previousDataAsOf = new Date('2026-12-06T08:00:00.000Z');
    const previousSuccessAt = new Date('2026-12-06T08:05:00.000Z');
    const store = createInMemoryPrisma([
      createSourceRow({
        sourceKey,
        lastContentHash: 'hash-previo-estable',
        lastDataAsOf: previousDataAsOf,
        lastSuccessAt: previousSuccessAt,
        lastError: 'fallo transitorio anterior',
      }),
    ]);

    const handler: SourceIngestionHandler = {
      sourceKey,
      ingest: vi.fn(async (ctx): Promise<SourceHandlerResult> => {
        expect(ctx.lastContentHash).toBe('hash-previo-estable');
        expect(ctx.lastDataAsOf).toEqual(previousDataAsOf);
        return {
          status: 'skipped',
          httpStatus: 200,
          attempts: 1,
          recordsRead: 0,
          recordsWritten: 0,
          // Aunque un handler devolviese ctx.now o null en skipped, el orquestador preserva source.lastDataAsOf
          dataAsOf: ctx.now,
        };
      }),
    };

    const orchestrator = new IngestionOrchestratorService(
      store.prisma,
      httpService,
    );
    orchestrator.registerHandler(handler);

    const summary = await orchestrator.runSource(sourceKey, 'schedule');

    expect(summary.status).toBe('skipped');
    expect(summary.skippedReason).toBe('unchanged_content');
    expect(summary.dataAsOf).toEqual(previousDataAsOf);
    expect(store.runs[0]?.status).toBe('skipped');
    expect(store.runs[0]?.dataAsOf).toEqual(previousDataAsOf);

    const updatedSource = store.sources.get(sourceKey);
    expect(updatedSource?.lastStatus).toBe('skipped');
    expect(updatedSource?.lastContentHash).toBe('hash-previo-estable');
    expect(updatedSource?.lastDataAsOf).toEqual(previousDataAsOf);
    expect(updatedSource?.lastSuccessAt).toBeInstanceOf(Date);
    expect(updatedSource?.lastSuccessAt?.getTime()).toBeGreaterThan(
      previousSuccessAt.getTime(),
    );
    expect(updatedSource?.lastError).toBeNull();
  });

  it('en skipped sin lastDataAsOf previo usa el dataAsOf real reportado por el handler (o null)', async () => {
    const sourceKey = SOURCE_KEYS.AEMET_OBSERVATION;
    const realObservationAt = new Date('2026-12-06T07:00:00.000Z');
    const store = createInMemoryPrisma([
      createSourceRow({
        sourceKey,
        lastContentHash: 'hash-estable',
        lastDataAsOf: null,
      }),
    ]);

    const handler: SourceIngestionHandler = {
      sourceKey,
      ingest: vi.fn(async (ctx): Promise<SourceHandlerResult> => {
        expect(ctx.lastDataAsOf).toBeNull();
        return {
          status: 'skipped',
          httpStatus: 200,
          attempts: 1,
          recordsRead: 0,
          recordsWritten: 0,
          dataAsOf: realObservationAt,
        };
      }),
    };

    const orchestrator = new IngestionOrchestratorService(
      store.prisma,
      httpService,
      [handler],
    );

    const summary = await orchestrator.runSource(sourceKey, 'schedule');

    expect(summary.status).toBe('skipped');
    expect(summary.dataAsOf).toEqual(realObservationAt);
    expect(store.sources.get(sourceKey)?.lastDataAsOf).toEqual(
      realObservationAt,
    );
    expect(store.runs[0]?.dataAsOf).toEqual(realObservationAt);
  });

  it('preserva lastSuccessAt, lastDataAsOf y lastContentHash tras fallo marcando stale=true', async () => {
    const sourceKey = SOURCE_KEYS.AEMET_OBSERVATION;
    const previousSuccessAt = new Date('2026-12-06T09:00:00.000Z');
    const previousDataAsOf = new Date('2026-12-06T08:50:00.000Z');
    const previousHash = 'hash-valido-previo';

    const store = createInMemoryPrisma([
      createSourceRow({
        sourceKey,
        provider: 'aemet',
        refreshIntervalSeconds: 3600,
        lastStatus: 'success',
        lastSuccessAt: previousSuccessAt,
        lastDataAsOf: previousDataAsOf,
        lastContentHash: previousHash,
        lastError: null,
      }),
    ]);

    const handler: SourceIngestionHandler = {
      sourceKey,
      ingest: vi.fn(async (): Promise<SourceHandlerResult> => {
        throw new HttpDownloadError('Respuesta HTTP 503 en AEMET', {
          statusCode: 503,
          attempts: 4,
          url: 'https://opendata.aemet.es/test',
          retryable: true,
        });
      }),
    };

    const orchestrator = new IngestionOrchestratorService(
      store.prisma,
      httpService,
      [handler],
    );

    const summary = await orchestrator.runSource(sourceKey, 'schedule');

    expect(summary.status).toBe('failed');
    expect(summary.httpStatus).toBe(503);
    expect(summary.attempts).toBe(4);
    expect(summary.errorMessage).toContain('503');

    expect(store.runs[0]).toMatchObject({
      status: 'failed',
      httpStatus: 503,
      attempts: 4,
      errorMessage: 'Respuesta HTTP 503 en AEMET',
    });

    const updatedSource = store.sources.get(sourceKey);
    expect(updatedSource).toBeDefined();
    expect(updatedSource?.lastStatus).toBe('failed');
    expect(updatedSource?.lastError).toBe('Respuesta HTTP 503 en AEMET');
    expect(updatedSource?.lastSuccessAt).toEqual(previousSuccessAt);
    expect(updatedSource?.lastDataAsOf).toEqual(previousDataAsOf);
    expect(updatedSource?.lastContentHash).toBe(previousHash);

    const isStale = computeSourceStaleness(
      {
        lastStatus: updatedSource?.lastStatus ?? null,
        lastSuccessAt: updatedSource?.lastSuccessAt ?? null,
        refreshIntervalSeconds: updatedSource?.refreshIntervalSeconds ?? null,
      },
      new Date('2026-12-06T09:15:00.000Z'),
    );
    expect(isStale).toBe(true);
  });

  it('bloquea ejecuciones concurrentes de la misma fuente sin tocar base de datos', async () => {
    const sourceKey = SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS;
    const store = createInMemoryPrisma([createSourceRow({ sourceKey })]);

    let releaseHandler!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseHandler = resolve;
    });

    const handler: SourceIngestionHandler = {
      sourceKey,
      ingest: vi.fn(async (): Promise<SourceHandlerResult> => {
        await gate;
        return {
          status: 'success',
          recordsRead: 10,
          recordsWritten: 10,
          dataAsOf: new Date('2026-12-06T10:00:00.000Z'),
        };
      }),
    };

    const orchestrator = new IngestionOrchestratorService(
      store.prisma,
      httpService,
      [handler],
    );

    const firstRunPromise = orchestrator.runSource(sourceKey, 'schedule');
    await Promise.resolve();

    const callsBeforeLocked = store.spies.findUnique.mock.calls.length;
    const secondResult = await orchestrator.runSource(sourceKey, 'manual');

    expect(secondResult).toEqual({
      sourceKey,
      status: 'locked',
      skippedReason: 'already_running',
    });
    expect(store.spies.findUnique.mock.calls.length).toBe(callsBeforeLocked);

    releaseHandler();
    const firstResult = await firstRunPromise;
    expect(firstResult.status).toBe('success');
    expect(orchestrator.isRunning(sourceKey)).toBe(false);
  });

  it('omite limpiamente fuentes inexistentes, deshabilitadas o sin handler', async () => {
    const store = createInMemoryPrisma([
      createSourceRow({
        sourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
        enabled: false,
      }),
      createSourceRow({
        sourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_PAPER,
        enabled: true,
      }),
    ]);

    const orchestrator = new IngestionOrchestratorService(
      store.prisma,
      httpService,
    );

    const missing = await orchestrator.runSource(
      SOURCE_KEYS.MALAGA_NEIGHBOURHOODS,
      'manual',
    );
    expect(missing).toMatchObject({
      sourceKey: SOURCE_KEYS.MALAGA_NEIGHBOURHOODS,
      status: 'skipped',
      skippedReason: 'source_not_found',
    });

    const disabled = await orchestrator.runSource(
      SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
      'manual',
    );
    expect(disabled).toMatchObject({
      sourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
      status: 'skipped',
      skippedReason: 'source_disabled',
    });

    const noHandler = await orchestrator.runSource(
      SOURCE_KEYS.MALAGA_CONTAINERS_PAPER,
      'manual',
    );
    expect(noHandler).toMatchObject({
      sourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_PAPER,
      status: 'skipped',
      skippedReason: 'handler_not_registered',
    });

    expect(store.spies.createRun).not.toHaveBeenCalled();
  });

  it('runOverdueSources ejecuta vencidas y nunca ejecutadas, omite frescas y manuales y aisla fallos', async () => {
    const now = new Date('2026-12-06T12:00:00.000Z');
    const store = createInMemoryPrisma([
      // Nunca ejecutada -> debe ejecutarse (y simulamos fallo para validar aislamiento)
      createSourceRow({
        sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
        refreshIntervalSeconds: 3600,
        lastSuccessAt: null,
      }),
      // Vencida (2 horas desde ultimo exito con intervalo 30 min) -> debe ejecutarse
      createSourceRow({
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        refreshIntervalSeconds: 1800,
        lastSuccessAt: new Date('2026-12-06T11:00:00.000Z'),
      }),
      // Fresca (hace 10 minutos con intervalo 1 hora) -> debe omitirse
      createSourceRow({
        sourceKey: SOURCE_KEYS.AEMET_FORECAST,
        refreshIntervalSeconds: 3600,
        lastSuccessAt: new Date('2026-12-06T11:50:00.000Z'),
      }),
      // Manual (refreshIntervalSeconds = null) -> debe omitirse
      createSourceRow({
        sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
        refreshIntervalSeconds: null,
        lastSuccessAt: null,
      }),
      // Vencida pero sin handler registrado -> debe omitirse
      createSourceRow({
        sourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
        refreshIntervalSeconds: 3600,
        lastSuccessAt: null,
      }),
    ]);

    const failingIngest = vi.fn(async (): Promise<SourceHandlerResult> => {
      throw new Error('Fallo temporal de red');
    });
    const okWarningIngest = vi.fn(async (): Promise<SourceHandlerResult> => ({
      status: 'success',
      recordsRead: 2,
      recordsWritten: 2,
      dataAsOf: now,
    }));
    const freshForecastIngest = vi.fn(
      async (): Promise<SourceHandlerResult> => ({
        status: 'success',
        recordsRead: 24,
        recordsWritten: 24,
        dataAsOf: now,
      }),
    );
    const manualIngest = vi.fn(async (): Promise<SourceHandlerResult> => ({
      status: 'success',
      recordsRead: 100,
      recordsWritten: 100,
      dataAsOf: now,
    }));

    const failingHandler: SourceIngestionHandler = {
      sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
      ingest: failingIngest,
    };

    const okWarningHandler: SourceIngestionHandler = {
      sourceKey: SOURCE_KEYS.AEMET_WARNING,
      ingest: okWarningIngest,
    };

    const freshForecastHandler: SourceIngestionHandler = {
      sourceKey: SOURCE_KEYS.AEMET_FORECAST,
      ingest: freshForecastIngest,
    };

    const manualHandler: SourceIngestionHandler = {
      sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
      ingest: manualIngest,
    };

    const orchestrator = new IngestionOrchestratorService(
      store.prisma,
      httpService,
      [failingHandler, okWarningHandler, freshForecastHandler, manualHandler],
    );

    const summaries = await orchestrator.runOverdueSources(now);

    expect(summaries).toHaveLength(2);
    expect(summaries.map((item) => [item.sourceKey, item.status])).toEqual([
      [SOURCE_KEYS.AEMET_OBSERVATION, 'failed'],
      [SOURCE_KEYS.AEMET_WARNING, 'success'],
    ]);
    expect(freshForecastIngest).not.toHaveBeenCalled();
    expect(manualIngest).not.toHaveBeenCalled();
  });
});
