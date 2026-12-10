import {
  ALL_SOURCE_KEYS,
  type IngestionTrigger,
  type SourceKey,
} from '../contracts/index.js';
import type { IngestionExecutionSummary } from '../ingestion/ingestion-orchestrator.service.js';

const VALID_SOURCE_KEYS: ReadonlySet<string> = new Set<string>(ALL_SOURCE_KEYS);

export type IngestCliCommand =
  | { readonly mode: 'list' }
  | { readonly mode: 'source'; readonly sourceKey: SourceKey }
  | { readonly mode: 'all' }
  | { readonly mode: 'overdue' };

export interface IngestCliOrchestrator {
  runSource(
    sourceKey: SourceKey,
    trigger: IngestionTrigger,
  ): Promise<IngestionExecutionSummary>;
  runOverdueSources(
    now?: Date,
    trigger?: IngestionTrigger,
  ): Promise<readonly IngestionExecutionSummary[]>;
}

export interface IngestCliCounts {
  readonly total: number;
  readonly succeeded: number;
  readonly skipped: number;
  readonly failed: number;
  readonly locked: number;
}

export interface IngestCliExecutionResult {
  readonly command: IngestCliCommand;
  readonly exitCode: 0 | 1;
  readonly sources: readonly SourceKey[];
  readonly summaries: readonly IngestionExecutionSummary[];
  readonly counts: IngestCliCounts;
}

function isSourceKey(value: string): value is SourceKey {
  return VALID_SOURCE_KEYS.has(value);
}

function formatValidSourceKeys(): string {
  return ALL_SOURCE_KEYS.join(', ');
}

function buildUsageMessage(): string {
  return (
    'Uso: ingest:source -- [--source <sourceKey> | <sourceKey> | --all | --overdue | --list]. ' +
    `Fuentes validas: ${formatValidSourceKeys()}.`
  );
}

function assertValidSourceKey(rawValue: string): SourceKey {
  const candidate = rawValue.trim();
  if (!isSourceKey(candidate)) {
    throw new Error(
      `Fuente desconocida: "${rawValue}". Fuentes validas: ${formatValidSourceKeys()}.`,
    );
  }
  return candidate;
}

/**
 * Parsea y valida los argumentos de la CLI de ingesta manual.
 */
export function parseIngestCliArgs(argv: readonly string[]): IngestCliCommand {
  const args = argv[0] === '--' ? argv.slice(1) : [...argv];

  if (args.length === 0) {
    throw new Error(
      `Debe indicar una fuente u opcion de ejecucion. ${buildUsageMessage()}`,
    );
  }

  const first = args[0];

  if (first === '--list') {
    if (args.length > 1) {
      throw new Error(
        `La opcion --list no admite argumentos adicionales. ${buildUsageMessage()}`,
      );
    }
    return { mode: 'list' };
  }

  if (first === '--all') {
    if (args.length > 1) {
      throw new Error(
        `La opcion --all no admite argumentos adicionales. ${buildUsageMessage()}`,
      );
    }
    return { mode: 'all' };
  }

  if (first === '--overdue') {
    if (args.length > 1) {
      throw new Error(
        `La opcion --overdue no admite argumentos adicionales. ${buildUsageMessage()}`,
      );
    }
    return { mode: 'overdue' };
  }

  if (first === '--source') {
    if (args.length < 2) {
      throw new Error(
        `La opcion --source requiere indicar un identificador de fuente. Fuentes validas: ${formatValidSourceKeys()}.`,
      );
    }
    if (args.length > 2) {
      throw new Error(
        `La opcion --source solo admite un identificador de fuente. ${buildUsageMessage()}`,
      );
    }
    return {
      mode: 'source',
      sourceKey: assertValidSourceKey(args[1]),
    };
  }

  if (first.startsWith('--source=')) {
    if (args.length > 1) {
      throw new Error(
        `La opcion --source no admite argumentos adicionales. ${buildUsageMessage()}`,
      );
    }
    const rawSourceKey = first.slice('--source='.length);
    if (rawSourceKey.trim() === '') {
      throw new Error(
        `La opcion --source requiere indicar un identificador de fuente. Fuentes validas: ${formatValidSourceKeys()}.`,
      );
    }
    return {
      mode: 'source',
      sourceKey: assertValidSourceKey(rawSourceKey),
    };
  }

  if (first.startsWith('-')) {
    throw new Error(`Opcion desconocida: "${first}". ${buildUsageMessage()}`);
  }

  if (args.length > 1) {
    throw new Error(
      `Solo se admite un argumento posicional de fuente. ${buildUsageMessage()}`,
    );
  }

  return {
    mode: 'source',
    sourceKey: assertValidSourceKey(first),
  };
}

function summarizeCounts(
  summaries: readonly IngestionExecutionSummary[],
): IngestCliCounts {
  let succeeded = 0;
  let skipped = 0;
  let failed = 0;
  let locked = 0;

  for (const summary of summaries) {
    switch (summary.status) {
      case 'success':
        succeeded += 1;
        break;
      case 'skipped':
        skipped += 1;
        break;
      case 'failed':
        failed += 1;
        break;
      case 'locked':
        locked += 1;
        break;
    }
  }

  return {
    total: summaries.length,
    succeeded,
    skipped,
    failed,
    locked,
  };
}

/**
 * Ejecuta el comando CLI sobre el orquestador de ingestas y calcula el resumen
 * estructurado junto con el codigo de salida del proceso.
 */
export async function executeIngestCliCommand(
  command: IngestCliCommand,
  orchestrator?: IngestCliOrchestrator,
): Promise<IngestCliExecutionResult> {
  if (command.mode === 'list') {
    return {
      command,
      exitCode: 0,
      sources: ALL_SOURCE_KEYS,
      summaries: [],
      counts: {
        total: 0,
        succeeded: 0,
        skipped: 0,
        failed: 0,
        locked: 0,
      },
    };
  }

  if (!orchestrator) {
    throw new Error(
      'Se requiere una instancia de IngestionOrchestratorService para ejecutar ingestas.',
    );
  }

  let summaries: IngestionExecutionSummary[];

  if (command.mode === 'source') {
    const summary = await orchestrator.runSource(command.sourceKey, 'manual');
    summaries = [summary];
  } else if (command.mode === 'all') {
    summaries = [];
    for (const sourceKey of ALL_SOURCE_KEYS) {
      try {
        const summary = await orchestrator.runSource(sourceKey, 'manual');
        summaries.push(summary);
      } catch (error: unknown) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        summaries.push({
          sourceKey,
          trigger: 'manual',
          status: 'failed',
          recordsRead: 0,
          recordsWritten: 0,
          dataAsOf: null,
          errorMessage,
        });
      }
    }
  } else {
    summaries = [...(await orchestrator.runOverdueSources())];
  }

  const counts = summarizeCounts(summaries);
  const exitCode: 0 | 1 = counts.failed > 0 ? 1 : 0;

  return {
    command,
    exitCode,
    sources: summaries.map((summary) => summary.sourceKey),
    summaries,
    counts,
  };
}

/**
 * Formatea en espanol el resultado de una ejecucion de la CLI de ingesta.
 */
export function formatIngestCliResult(
  result: IngestCliExecutionResult,
): string {
  if (result.command.mode === 'list') {
    const lines = [
      `Fuentes disponibles (${result.sources.length}):`,
      ...result.sources.map((sourceKey) => `- ${sourceKey}`),
    ];
    return lines.join('\n');
  }

  if (result.summaries.length === 0) {
    return 'No hay fuentes pendientes de ejecucion.';
  }

  const lines: string[] = [];
  for (const summary of result.summaries) {
    const details: string[] = [`estado=${summary.status}`];
    if (summary.skippedReason) {
      details.push(`motivo=${summary.skippedReason}`);
    }
    if (summary.durationMs !== undefined) {
      details.push(`duracion=${summary.durationMs}ms`);
    }
    if (
      summary.recordsRead !== undefined ||
      summary.recordsWritten !== undefined
    ) {
      details.push(
        `leidos=${summary.recordsRead ?? 0}`,
        `escritos=${summary.recordsWritten ?? 0}`,
      );
    }
    if (summary.errorMessage) {
      details.push(`error=${summary.errorMessage}`);
    }
    lines.push(`- ${summary.sourceKey}: ${details.join(', ')}`);
  }

  lines.push(
    `Resumen: total=${result.counts.total}, exitosas=${result.counts.succeeded}, omitidas=${result.counts.skipped}, bloqueadas=${result.counts.locked}, fallidas=${result.counts.failed}.`,
  );

  return lines.join('\n');
}
