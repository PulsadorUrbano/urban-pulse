import type { SourceKey } from './source-keys.js';

export type IngestionTrigger = 'startup' | 'schedule' | 'manual';

export type IngestionRunStatus = 'running' | 'success' | 'skipped' | 'failed';

export type SourceLastStatus = 'success' | 'skipped' | 'failed';

export interface HttpFetchOptions {
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
  readonly maxRetries?: number;
  readonly baseDelayMs?: number;
}

export interface HttpFetchResult {
  readonly buffer: Buffer;
  readonly status: number;
  readonly contentType: string | null;
  readonly attempts: number;
  readonly lastModified: Date | null;
  readonly etag: string | null;
  readonly finalUrl: string;
}

export interface HttpFetcher {
  fetchBuffer(options: HttpFetchOptions): Promise<HttpFetchResult>;
}

export interface SourceRunContext {
  readonly sourceKey: SourceKey;
  readonly datasetUrl: string;
  readonly lastContentHash: string | null;
  readonly lastDataAsOf?: Date | null;
  readonly now: Date;
  readonly http: HttpFetcher;
}

export interface SourceHandlerResult {
  readonly status: 'success' | 'skipped';
  readonly httpStatus?: number;
  readonly attempts?: number;
  readonly contentHash?: string;
  readonly recordsRead: number;
  readonly recordsWritten: number;
  readonly dataAsOf: Date | null;
}

export interface SourceIngestionHandler {
  readonly sourceKey: SourceKey;
  ingest(ctx: SourceRunContext): Promise<SourceHandlerResult>;
}

export const SOURCE_INGESTION_HANDLERS = Symbol('SOURCE_INGESTION_HANDLERS');

export interface StalenessInput {
  readonly lastStatus: string | null;
  readonly lastSuccessAt: Date | null;
  readonly refreshIntervalSeconds: number | null;
}

/**
 * Calcula si una fuente se considera desactualizada (`stale`).
 * - Sin ninguna ejecucion exitosa previa -> stale = true
 * - Ultima ejecucion fallida -> stale = true
 * - Fuente manual (sin intervalo) con exito previo -> stale = false
 * - Fuente periodica superando 2x su intervalo desde el ultimo exito -> stale = true
 */
export function computeSourceStaleness(
  input: StalenessInput,
  now: Date = new Date(),
): boolean {
  if (input.lastSuccessAt === null) {
    return true;
  }

  if (input.lastStatus === 'failed') {
    return true;
  }

  if (
    input.refreshIntervalSeconds === null ||
    input.refreshIntervalSeconds <= 0
  ) {
    return false;
  }

  const maxAgeMs = input.refreshIntervalSeconds * 2 * 1000;
  return now.getTime() - input.lastSuccessAt.getTime() > maxAgeMs;
}
