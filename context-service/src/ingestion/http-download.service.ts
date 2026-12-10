import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type {
  HttpFetcher,
  HttpFetchOptions,
  HttpFetchResult,
} from '../contracts/index.js';

export const DEFAULT_HTTP_TIMEOUT_MS = 15_000;
export const DEFAULT_HTTP_MAX_BYTES = 50 * 1024 * 1024;
export const DEFAULT_HTTP_MAX_RETRIES = 3;
export const DEFAULT_HTTP_BASE_DELAY_MS = 500;
export const MAX_RETRY_AFTER_MS = 60_000;
export const DEFAULT_USER_AGENT = 'urban-pulse-context-service/1.0';

export type FetchFn = typeof globalThis.fetch;
export type SleepFn = (delayMs: number) => Promise<void>;
export type RandomFn = () => number;

export const HTTP_DOWNLOAD_DEPS = Symbol('HTTP_DOWNLOAD_DEPS');

export interface HttpDownloadServiceDeps {
  readonly fetchFn?: FetchFn;
  readonly sleepFn?: SleepFn;
  readonly randomFn?: RandomFn;
}

export interface HttpDownloadErrorDetails {
  readonly statusCode: number | null;
  readonly attempts: number;
  readonly url: string;
  readonly retryable: boolean;
  readonly cause?: unknown;
}

/**
 * Error estructurado para fallos durante descargas HTTP externas.
 */
export class HttpDownloadError extends Error {
  readonly statusCode: number | null;
  readonly attempts: number;
  readonly url: string;
  readonly retryable: boolean;

  constructor(message: string, details: HttpDownloadErrorDetails) {
    super(
      message,
      details.cause !== undefined ? { cause: details.cause } : undefined,
    );
    this.name = 'HttpDownloadError';
    this.statusCode = details.statusCode;
    this.attempts = details.attempts;
    this.url = details.url;
    this.retryable = details.retryable;
  }
}

function defaultSleep(delayMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, delayMs);
    timer.unref();
  });
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function parseLastModified(headerValue: string | null): Date | null {
  if (!headerValue) {
    return null;
  }
  const parsed = new Date(headerValue);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) {
    return null;
  }

  const trimmed = headerValue.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    if (!Number.isFinite(seconds) || seconds < 0) {
      return null;
    }
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
  }

  const parsedDate = Date.parse(trimmed);
  if (!Number.isNaN(parsedDate)) {
    const deltaMs = Math.max(0, parsedDate - Date.now());
    return Math.min(deltaMs, MAX_RETRY_AFTER_MS);
  }

  return null;
}

function buildRequestHeaders(
  customHeaders?: Readonly<Record<string, string>>,
): Record<string, string> {
  const headers: Record<string, string> = {};
  let hasUserAgent = false;

  if (customHeaders) {
    for (const [key, value] of Object.entries(customHeaders)) {
      headers[key] = value;
      if (key.toLowerCase() === 'user-agent') {
        hasUserAgent = true;
      }
    }
  }

  if (!hasUserAgent) {
    headers['User-Agent'] = DEFAULT_USER_AGENT;
  }

  return headers;
}

function formatUnknownError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/**
 * Servicio reutilizable de descarga HTTP con timeout, limite de tamano en streaming
 * y reintentos con backoff exponencial para errores transitorios.
 */
@Injectable()
export class HttpDownloadService implements HttpFetcher {
  private readonly logger = new Logger(HttpDownloadService.name);
  private readonly fetchFn: FetchFn;
  private readonly sleepFn: SleepFn;
  private readonly randomFn: RandomFn;

  constructor(
    @Optional()
    @Inject(HTTP_DOWNLOAD_DEPS)
    deps?: HttpDownloadServiceDeps,
  ) {
    this.fetchFn = deps?.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.sleepFn = deps?.sleepFn ?? defaultSleep;
    this.randomFn = deps?.randomFn ?? Math.random;
  }

  async fetchBuffer(options: HttpFetchOptions): Promise<HttpFetchResult> {
    const timeoutMs = options.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
    const maxBytes = options.maxBytes ?? DEFAULT_HTTP_MAX_BYTES;
    const maxRetries = Math.max(
      0,
      options.maxRetries ?? DEFAULT_HTTP_MAX_RETRIES,
    );
    const baseDelayMs = Math.max(
      0,
      options.baseDelayMs ?? DEFAULT_HTTP_BASE_DELAY_MS,
    );
    const totalAttempts = maxRetries + 1;
    const headers = buildRequestHeaders(options.headers);

    for (let attempt = 1; attempt <= totalAttempts; attempt += 1) {
      const controller = new AbortController();
      let timedOut = false;

      const timeoutTimer = setTimeout(() => {
        timedOut = true;
        controller.abort(
          new Error(
            `Tiempo de espera agotado (${timeoutMs} ms) al descargar ${options.url}`,
          ),
        );
      }, timeoutMs);
      timeoutTimer.unref();

      try {
        const response = await this.fetchFn(options.url, {
          method: 'GET',
          headers,
          signal: controller.signal,
          redirect: 'follow',
        });

        if (!response.ok) {
          await this.safeCancelBody(response);
          const retryable = isRetryableStatus(response.status);
          const httpError = new HttpDownloadError(
            `Respuesta HTTP ${response.status} al descargar ${options.url}`,
            {
              statusCode: response.status,
              attempts: attempt,
              url: options.url,
              retryable,
            },
          );

          if (!retryable || attempt >= totalAttempts) {
            throw httpError;
          }

          const retryAfterMs = parseRetryAfterMs(
            response.headers.get('retry-after'),
          );
          const delayMs =
            retryAfterMs ?? this.computeBackoffDelayMs(attempt, baseDelayMs);

          this.logger.warn(
            `Intento ${attempt}/${totalAttempts} fallido con HTTP ${response.status} en ${options.url}. Reintentando en ${delayMs} ms.`,
          );
          await this.sleepFn(delayMs);
          continue;
        }

        const buffer = await this.readResponseWithLimit(
          response,
          maxBytes,
          options.url,
          attempt,
          controller,
        );

        return {
          buffer,
          status: response.status,
          contentType: response.headers.get('content-type'),
          attempts: attempt,
          lastModified: parseLastModified(
            response.headers.get('last-modified'),
          ),
          etag: response.headers.get('etag'),
          finalUrl:
            response.url && response.url.length > 0
              ? response.url
              : options.url,
        };
      } catch (error: unknown) {
        if (error instanceof HttpDownloadError) {
          if (!error.retryable || attempt >= totalAttempts) {
            throw error;
          }
          const delayMs = this.computeBackoffDelayMs(attempt, baseDelayMs);
          this.logger.warn(
            `Intento ${attempt}/${totalAttempts} fallido en ${options.url}: ${error.message}. Reintentando en ${delayMs} ms.`,
          );
          await this.sleepFn(delayMs);
          continue;
        }

        const reason = timedOut
          ? `Tiempo de espera agotado (${timeoutMs} ms) al descargar ${options.url}`
          : `Error de red al descargar ${options.url}: ${formatUnknownError(error)}`;

        const wrappedError = new HttpDownloadError(reason, {
          statusCode: null,
          attempts: attempt,
          url: options.url,
          retryable: true,
          cause: error,
        });

        if (attempt >= totalAttempts) {
          throw wrappedError;
        }

        const delayMs = this.computeBackoffDelayMs(attempt, baseDelayMs);
        this.logger.warn(
          `Intento ${attempt}/${totalAttempts} fallido en ${options.url}: ${reason}. Reintentando en ${delayMs} ms.`,
        );
        await this.sleepFn(delayMs);
      } finally {
        clearTimeout(timeoutTimer);
      }
    }

    throw new HttpDownloadError(
      `Se agotaron todos los intentos de descarga para ${options.url}`,
      {
        statusCode: null,
        attempts: totalAttempts,
        url: options.url,
        retryable: true,
      },
    );
  }

  private computeBackoffDelayMs(attempt: number, baseDelayMs: number): number {
    if (baseDelayMs <= 0) {
      return 0;
    }
    const exponentialMs = baseDelayMs * 2 ** (attempt - 1);
    const jitterMs = Math.floor(baseDelayMs * 0.25 * this.randomFn());
    return exponentialMs + jitterMs;
  }

  private async readResponseWithLimit(
    response: Response,
    maxBytes: number,
    url: string,
    attempt: number,
    controller: AbortController,
  ): Promise<Buffer> {
    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const declaredBytes = Number.parseInt(contentLengthHeader, 10);
      if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
        await this.safeCancelBody(response);
        controller.abort();
        throw new HttpDownloadError(
          `El contenido declarado (${declaredBytes} bytes) supera el limite maximo de ${maxBytes} bytes en ${url}`,
          {
            statusCode: response.status,
            attempts: attempt,
            url,
            retryable: false,
          },
        );
      }
    }

    if (!response.body) {
      const raw = Buffer.from(await response.arrayBuffer());
      if (raw.byteLength > maxBytes) {
        throw new HttpDownloadError(
          `La respuesta (${raw.byteLength} bytes) supera el limite maximo de ${maxBytes} bytes en ${url}`,
          {
            statusCode: response.status,
            attempts: attempt,
            url,
            retryable: false,
          },
        );
      }
      return raw;
    }

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > maxBytes) {
            await reader.cancel().catch(() => undefined);
            controller.abort();
            throw new HttpDownloadError(
              `La descarga supera el limite maximo de ${maxBytes} bytes en ${url}`,
              {
                statusCode: response.status,
                attempts: attempt,
                url,
                retryable: false,
              },
            );
          }
          chunks.push(
            Buffer.from(value.buffer, value.byteOffset, value.byteLength),
          );
        }
      }
    } finally {
      reader.releaseLock();
    }

    return Buffer.concat(chunks, totalBytes);
  }

  private async safeCancelBody(response: Response): Promise<void> {
    if (!response.body) {
      return;
    }
    try {
      await response.body.cancel();
    } catch {
      // Ignoramos errores al cancelar cuerpos descartados.
    }
  }
}
