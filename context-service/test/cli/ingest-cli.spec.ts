import { describe, expect, it, vi } from 'vitest';
import {
  executeIngestCliCommand,
  formatIngestCliResult,
  parseIngestCliArgs,
  type IngestCliOrchestrator,
} from '../../src/cli/ingest-cli.js';
import {
  ALL_SOURCE_KEYS,
  SOURCE_KEYS,
  type IngestionTrigger,
  type SourceKey,
} from '../../src/contracts/index.js';
import type { IngestionExecutionSummary } from '../../src/ingestion/ingestion-orchestrator.service.js';

function createSummary(
  sourceKey: SourceKey,
  status: IngestionExecutionSummary['status'] = 'success',
  extra: Partial<IngestionExecutionSummary> = {},
): IngestionExecutionSummary {
  return {
    sourceKey,
    trigger: 'manual',
    status,
    durationMs: 25,
    recordsRead: status === 'failed' ? 0 : 10,
    recordsWritten: status === 'success' ? 10 : 0,
    dataAsOf: status === 'failed' ? null : new Date('2026-12-06T10:00:00.000Z'),
    errorMessage: status === 'failed' ? 'Error simulado' : null,
    ...extra,
  };
}

function createOrchestratorMock(): {
  orchestrator: IngestCliOrchestrator;
  runSource: ReturnType<
    typeof vi.fn<
      (
        sourceKey: SourceKey,
        trigger: IngestionTrigger,
      ) => Promise<IngestionExecutionSummary>
    >
  >;
  runOverdueSources: ReturnType<
    typeof vi.fn<
      (
        now?: Date,
        trigger?: IngestionTrigger,
      ) => Promise<readonly IngestionExecutionSummary[]>
    >
  >;
} {
  const runSource = vi.fn<
    (
      sourceKey: SourceKey,
      trigger: IngestionTrigger,
    ) => Promise<IngestionExecutionSummary>
  >(async (sourceKey) => createSummary(sourceKey, 'success'));

  const runOverdueSources = vi.fn<
    (
      now?: Date,
      trigger?: IngestionTrigger,
    ) => Promise<readonly IngestionExecutionSummary[]>
  >(async () => []);

  return {
    orchestrator: {
      runSource,
      runOverdueSources,
    },
    runSource,
    runOverdueSources,
  };
}

describe('parseIngestCliArgs', () => {
  it('soporta --list', () => {
    expect(parseIngestCliArgs(['--list'])).toEqual({ mode: 'list' });
  });

  it('soporta --source <sourceKey> y --source=<sourceKey>', () => {
    expect(
      parseIngestCliArgs(['--source', SOURCE_KEYS.MALAGA_POPULATION]),
    ).toEqual({
      mode: 'source',
      sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
    });

    expect(
      parseIngestCliArgs([`--source=${SOURCE_KEYS.MALAGA_POPULATION}`]),
    ).toEqual({
      mode: 'source',
      sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
    });
  });

  it('soporta clave de fuente posicional y separador -- inicial', () => {
    expect(parseIngestCliArgs([SOURCE_KEYS.MALAGA_POPULATION])).toEqual({
      mode: 'source',
      sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
    });

    expect(parseIngestCliArgs(['--', SOURCE_KEYS.MALAGA_POPULATION])).toEqual({
      mode: 'source',
      sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
    });
  });

  it('soporta --all y --overdue', () => {
    expect(parseIngestCliArgs(['--all'])).toEqual({ mode: 'all' });
    expect(parseIngestCliArgs(['--overdue'])).toEqual({ mode: 'overdue' });
  });

  it('lanza un error en espanol listando las claves validas ante una fuente desconocida', () => {
    expect(() => parseIngestCliArgs(['fuente_inexistente'])).toThrowError(
      /Fuente desconocida: "fuente_inexistente".*malaga_population.*aemet_warning/,
    );

    expect(() =>
      parseIngestCliArgs(['--source', 'fuente_inexistente']),
    ).toThrowError(
      /Fuente desconocida: "fuente_inexistente".*malaga_neighbourhoods/,
    );
  });

  it('rechaza argumentos vacios, opciones desconocidas o argumentos sobrantes', () => {
    expect(() => parseIngestCliArgs([])).toThrowError(
      /Debe indicar una fuente u opcion/,
    );
    expect(() => parseIngestCliArgs(['--unknown'])).toThrowError(
      /Opcion desconocida: "--unknown"/,
    );
    expect(() => parseIngestCliArgs(['--source'])).toThrowError(
      /requiere indicar un identificador de fuente/,
    );
    expect(() => parseIngestCliArgs(['--all', '--overdue'])).toThrowError(
      /no admite argumentos adicionales/,
    );
  });
});

describe('executeIngestCliCommand', () => {
  it('devuelve las 11 fuentes canonicas en --list con exitCode 0 sin invocar el orquestador', async () => {
    const { orchestrator, runSource, runOverdueSources } =
      createOrchestratorMock();

    const result = await executeIngestCliCommand(
      parseIngestCliArgs(['--list']),
      orchestrator,
    );

    expect(result.exitCode).toBe(0);
    expect(result.sources).toEqual(ALL_SOURCE_KEYS);
    expect(result.sources).toHaveLength(11);
    expect(runSource).not.toHaveBeenCalled();
    expect(runOverdueSources).not.toHaveBeenCalled();

    const formatted = formatIngestCliResult(result);
    expect(formatted).toContain('Fuentes disponibles (11):');
    for (const key of ALL_SOURCE_KEYS) {
      expect(formatted).toContain(key);
    }
  });

  it('ejecuta --source malaga_population con trigger manual y devuelve exitCode 0 en exito u omision', async () => {
    const { orchestrator, runSource } = createOrchestratorMock();
    runSource.mockResolvedValueOnce(
      createSummary(SOURCE_KEYS.MALAGA_POPULATION, 'skipped', {
        skippedReason: 'unchanged_content',
      }),
    );

    const command = parseIngestCliArgs([
      '--source',
      SOURCE_KEYS.MALAGA_POPULATION,
    ]);
    const result = await executeIngestCliCommand(command, orchestrator);

    expect(runSource).toHaveBeenCalledTimes(1);
    expect(runSource).toHaveBeenCalledWith(
      SOURCE_KEYS.MALAGA_POPULATION,
      'manual',
    );
    expect(result.exitCode).toBe(0);
    expect(result.counts).toEqual({
      total: 1,
      succeeded: 0,
      skipped: 1,
      failed: 0,
      locked: 0,
    });
  });

  it('ejecuta la fuente posicional malaga_population y devuelve exitCode 1 si falla', async () => {
    const { orchestrator, runSource } = createOrchestratorMock();
    runSource.mockResolvedValueOnce(
      createSummary(SOURCE_KEYS.MALAGA_POPULATION, 'failed', {
        errorMessage: 'HTTP 503',
      }),
    );

    const command = parseIngestCliArgs([SOURCE_KEYS.MALAGA_POPULATION]);
    const result = await executeIngestCliCommand(command, orchestrator);

    expect(runSource).toHaveBeenCalledWith(
      SOURCE_KEYS.MALAGA_POPULATION,
      'manual',
    );
    expect(result.exitCode).toBe(1);
    expect(result.counts.failed).toBe(1);
    expect(formatIngestCliResult(result)).toContain('HTTP 503');
  });

  it('ejecuta las 11 fuentes secuencialmente en --all incluyendo malaga_population', async () => {
    const { orchestrator, runSource } = createOrchestratorMock();
    const executionOrder: SourceKey[] = [];
    let inFlight = 0;
    let maxInFlight = 0;

    runSource.mockImplementation(async (sourceKey) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      executionOrder.push(sourceKey);
      await Promise.resolve();
      inFlight -= 1;
      return createSummary(sourceKey, 'success');
    });

    const result = await executeIngestCliCommand(
      parseIngestCliArgs(['--all']),
      orchestrator,
    );

    expect(executionOrder).toEqual(ALL_SOURCE_KEYS);
    expect(executionOrder).toContain(SOURCE_KEYS.MALAGA_POPULATION);
    expect(maxInFlight).toBe(1);
    expect(result.exitCode).toBe(0);
    expect(result.counts).toEqual({
      total: 11,
      succeeded: 11,
      skipped: 0,
      failed: 0,
      locked: 0,
    });
  });

  it('devuelve exitCode 1 en --all si falla alguna fuente pero continua con el resto', async () => {
    const { orchestrator, runSource } = createOrchestratorMock();

    runSource.mockImplementation(async (sourceKey) => {
      if (sourceKey === SOURCE_KEYS.AEMET_OBSERVATION) {
        return createSummary(sourceKey, 'failed', {
          errorMessage: 'AEMET_API_KEY ausente',
        });
      }
      if (sourceKey === SOURCE_KEYS.MALAGA_NEIGHBOURHOODS) {
        return createSummary(sourceKey, 'skipped', {
          skippedReason: 'unchanged_content',
        });
      }
      return createSummary(sourceKey, 'success');
    });

    const result = await executeIngestCliCommand(
      parseIngestCliArgs(['--all']),
      orchestrator,
    );

    expect(runSource).toHaveBeenCalledTimes(11);
    expect(result.exitCode).toBe(1);
    expect(result.counts).toEqual({
      total: 11,
      succeeded: 9,
      skipped: 1,
      failed: 1,
      locked: 0,
    });
  });

  it('ejecuta orchestrator.runOverdueSources() en --overdue y refleja exito o fallo en exitCode', async () => {
    const { orchestrator, runOverdueSources, runSource } =
      createOrchestratorMock();

    runOverdueSources.mockResolvedValueOnce([
      createSummary(SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS, 'success'),
      createSummary(SOURCE_KEYS.MALAGA_CONTAINERS_RSU, 'skipped', {
        skippedReason: 'unchanged_content',
      }),
    ]);

    const okResult = await executeIngestCliCommand(
      parseIngestCliArgs(['--overdue']),
      orchestrator,
    );

    expect(runOverdueSources).toHaveBeenCalledTimes(1);
    expect(runSource).not.toHaveBeenCalled();
    expect(okResult.exitCode).toBe(0);
    expect(okResult.counts).toEqual({
      total: 2,
      succeeded: 1,
      skipped: 1,
      failed: 0,
      locked: 0,
    });

    runOverdueSources.mockResolvedValueOnce([
      createSummary(SOURCE_KEYS.AEMET_WARNING, 'failed', {
        errorMessage: 'Timeout',
      }),
    ]);

    const failResult = await executeIngestCliCommand(
      parseIngestCliArgs(['--overdue']),
      orchestrator,
    );

    expect(failResult.exitCode).toBe(1);
    expect(failResult.counts.failed).toBe(1);
  });

  it(
    'no autoejecuta la CLI al importar el modulo entrypoint ingest.ts',
    async () => {
      const module = await import('../../src/cli/ingest.js');
      expect(typeof module.runIngestCli).toBe('function');
    },
    15_000,
  );
});
