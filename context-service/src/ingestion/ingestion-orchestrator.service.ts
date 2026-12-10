import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  ALL_SOURCE_KEYS,
  SOURCE_INGESTION_HANDLERS,
  type IngestionTrigger,
  type SourceIngestionHandler,
  type SourceKey,
} from '../contracts/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  HttpDownloadError,
  HttpDownloadService,
} from './http-download.service.js';

const MAX_ERROR_MESSAGE_LENGTH = 2000;
const VALID_SOURCE_KEYS: ReadonlySet<string> = new Set<string>(ALL_SOURCE_KEYS);

export type IngestionExecutionStatus =
  | 'success'
  | 'skipped'
  | 'failed'
  | 'locked';

export type IngestionSkippedReason =
  | 'already_running'
  | 'source_not_found'
  | 'source_disabled'
  | 'handler_not_registered'
  | 'unchanged_content';

export interface IngestionExecutionSummary {
  readonly sourceKey: SourceKey;
  readonly runId?: string;
  readonly trigger?: IngestionTrigger;
  readonly status: IngestionExecutionStatus;
  readonly skippedReason?: IngestionSkippedReason;
  readonly durationMs?: number;
  readonly httpStatus?: number | null;
  readonly attempts?: number;
  readonly recordsRead?: number;
  readonly recordsWritten?: number;
  readonly dataAsOf?: Date | null;
  readonly errorMessage?: string | null;
}

function isSourceKey(value: string): value is SourceKey {
  return VALID_SOURCE_KEYS.has(value);
}

function truncateErrorMessage(message: string): string {
  if (message.length <= MAX_ERROR_MESSAGE_LENGTH) {
    return message;
  }
  return `${message.slice(0, MAX_ERROR_MESSAGE_LENGTH - 3)}...`;
}

function extractFailureDetails(error: unknown): {
  readonly message: string;
  readonly httpStatus: number | null;
  readonly attempts: number;
} {
  if (error instanceof HttpDownloadError) {
    return {
      message: truncateErrorMessage(error.message),
      httpStatus: error.statusCode,
      attempts: error.attempts,
    };
  }

  if (error instanceof Error) {
    return {
      message: truncateErrorMessage(error.message),
      httpStatus: null,
      attempts: 1,
    };
  }

  return {
    message: truncateErrorMessage(String(error)),
    httpStatus: null,
    attempts: 1,
  };
}

/**
 * Orquestador central de ingestas con bloqueo por fuente, trazabilidad en
 * `ingestion_run` y tolerancia a fallos preservando el ultimo estado valido.
 */
@Injectable()
export class IngestionOrchestratorService {
  private readonly logger = new Logger(IngestionOrchestratorService.name);
  private readonly handlers = new Map<SourceKey, SourceIngestionHandler>();
  private readonly runningSources = new Set<SourceKey>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly httpDownload: HttpDownloadService,
    @Optional()
    @Inject(SOURCE_INGESTION_HANDLERS)
    initialHandlers?: readonly SourceIngestionHandler[],
  ) {
    if (initialHandlers) {
      for (const handler of initialHandlers) {
        this.registerHandler(handler);
      }
    }
  }

  registerHandler(handler: SourceIngestionHandler): void {
    if (this.handlers.has(handler.sourceKey)) {
      this.logger.warn(
        `Reemplazando handler ya registrado para la fuente ${handler.sourceKey}.`,
      );
    }
    this.handlers.set(handler.sourceKey, handler);
  }

  getRegisteredSourceKeys(): readonly SourceKey[] {
    return Array.from(this.handlers.keys());
  }

  hasHandler(sourceKey: SourceKey): boolean {
    return this.handlers.has(sourceKey);
  }

  isRunning(sourceKey: SourceKey): boolean {
    return this.runningSources.has(sourceKey);
  }

  async runSource(
    sourceKey: SourceKey,
    trigger: IngestionTrigger,
  ): Promise<IngestionExecutionSummary> {
    if (this.runningSources.has(sourceKey)) {
      this.logger.warn(
        `Ejecucion omitida para ${sourceKey}: ya existe una ingesta en curso.`,
      );
      return {
        sourceKey,
        status: 'locked',
        skippedReason: 'already_running',
      };
    }

    this.runningSources.add(sourceKey);

    try {
      const source = await this.prisma.dataSource.findUnique({
        where: { sourceKey },
      });

      if (!source) {
        this.logger.warn(
          `Fuente ${sourceKey} no encontrada en data_source. Se omite la ejecucion.`,
        );
        return {
          sourceKey,
          trigger,
          status: 'skipped',
          skippedReason: 'source_not_found',
        };
      }

      if (!source.enabled) {
        this.logger.warn(
          `Fuente ${sourceKey} deshabilitada en data_source. Se omite la ejecucion.`,
        );
        return {
          sourceKey,
          trigger,
          status: 'skipped',
          skippedReason: 'source_disabled',
        };
      }

      const handler = this.handlers.get(sourceKey);
      if (!handler) {
        this.logger.warn(
          `No hay handler registrado para la fuente ${sourceKey}. Se omite la ejecucion.`,
        );
        return {
          sourceKey,
          trigger,
          status: 'skipped',
          skippedReason: 'handler_not_registered',
        };
      }

      const startedAt = new Date();
      const run = await this.prisma.ingestionRun.create({
        data: {
          sourceKey,
          trigger,
          status: 'running',
          startedAt,
        },
      });

      try {
        const result = await handler.ingest({
          sourceKey,
          datasetUrl: source.datasetUrl,
          lastContentHash: source.lastContentHash,
          lastDataAsOf: source.lastDataAsOf,
          now: startedAt,
          http: this.httpDownload,
        });

        const finishedAt = new Date();
        const durationMs = Math.max(
          0,
          finishedAt.getTime() - startedAt.getTime(),
        );
        const httpStatus = result.httpStatus ?? null;
        const attempts = result.attempts ?? 1;
        const effectiveHash = result.contentHash ?? source.lastContentHash;
        const effectiveDataAsOf =
          result.status === 'skipped'
            ? (source.lastDataAsOf ?? result.dataAsOf)
            : (result.dataAsOf ?? source.lastDataAsOf);

        await this.prisma.ingestionRun.update({
          where: { id: run.id },
          data: {
            status: result.status,
            finishedAt,
            durationMs,
            httpStatus,
            attempts,
            contentHash: result.contentHash ?? null,
            recordsRead: result.recordsRead,
            recordsWritten: result.recordsWritten,
            dataAsOf: effectiveDataAsOf,
          },
        });

        await this.prisma.dataSource.update({
          where: { sourceKey },
          data: {
            lastStatus: result.status,
            lastSuccessAt: finishedAt,
            lastDataAsOf: effectiveDataAsOf,
            lastContentHash: effectiveHash,
            lastError: null,
          },
        });

        this.logger.log(
          `Ingesta ${sourceKey} finalizada con estado ${result.status} en ${durationMs} ms (leidos=${result.recordsRead}, escritos=${result.recordsWritten}).`,
        );

        return {
          sourceKey,
          runId: run.id,
          trigger,
          status: result.status,
          ...(result.status === 'skipped'
            ? { skippedReason: 'unchanged_content' as const }
            : {}),
          durationMs,
          httpStatus,
          attempts,
          recordsRead: result.recordsRead,
          recordsWritten: result.recordsWritten,
          dataAsOf: effectiveDataAsOf,
          errorMessage: null,
        };
      } catch (error: unknown) {
        const finishedAt = new Date();
        const durationMs = Math.max(
          0,
          finishedAt.getTime() - startedAt.getTime(),
        );
        const failure = extractFailureDetails(error);

        await this.prisma.ingestionRun.update({
          where: { id: run.id },
          data: {
            status: 'failed',
            finishedAt,
            durationMs,
            httpStatus: failure.httpStatus,
            attempts: failure.attempts,
            errorMessage: failure.message,
          },
        });

        // No sobrescribimos lastSuccessAt, lastDataAsOf ni lastContentHash para
        // preservar los ultimos datos validos como desactualizados (stale = true).
        await this.prisma.dataSource.update({
          where: { sourceKey },
          data: {
            lastStatus: 'failed',
            lastError: failure.message,
          },
        });

        this.logger.error(
          `Error en la ingesta de ${sourceKey} (${durationMs} ms): ${failure.message}`,
        );

        return {
          sourceKey,
          runId: run.id,
          trigger,
          status: 'failed',
          durationMs,
          httpStatus: failure.httpStatus,
          attempts: failure.attempts,
          recordsRead: 0,
          recordsWritten: 0,
          dataAsOf: null,
          errorMessage: failure.message,
        };
      }
    } finally {
      this.runningSources.delete(sourceKey);
    }
  }

  async runOverdueSources(
    now: Date = new Date(),
    trigger: IngestionTrigger = 'startup',
  ): Promise<readonly IngestionExecutionSummary[]> {
    const sources = await this.prisma.dataSource.findMany({
      where: {
        enabled: true,
        refreshIntervalSeconds: { not: null },
      },
      orderBy: { sourceKey: 'asc' },
    });

    const summaries: IngestionExecutionSummary[] = [];

    for (const source of sources) {
      if (
        source.refreshIntervalSeconds === null ||
        source.refreshIntervalSeconds <= 0
      ) {
        continue;
      }

      if (!isSourceKey(source.sourceKey)) {
        this.logger.warn(
          `Clave de fuente desconocida en data_source: ${source.sourceKey}. Se omite en catch-up.`,
        );
        continue;
      }

      if (!this.handlers.has(source.sourceKey)) {
        continue;
      }

      const intervalMs = source.refreshIntervalSeconds * 1000;
      const isOverdue =
        source.lastSuccessAt === null ||
        now.getTime() - source.lastSuccessAt.getTime() >= intervalMs;

      if (!isOverdue) {
        continue;
      }

      try {
        const summary = await this.runSource(source.sourceKey, trigger);
        summaries.push(summary);
      } catch (error: unknown) {
        const failure = extractFailureDetails(error);
        this.logger.error(
          `Error inesperado ejecutando fuente vencida ${source.sourceKey}: ${failure.message}`,
        );
        summaries.push({
          sourceKey: source.sourceKey,
          trigger,
          status: 'failed',
          httpStatus: failure.httpStatus,
          attempts: failure.attempts,
          recordsRead: 0,
          recordsWritten: 0,
          dataAsOf: null,
          errorMessage: failure.message,
        });
      }
    }

    return summaries;
  }
}
