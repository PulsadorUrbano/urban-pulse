import { describe, expect, it, vi } from 'vitest';
import {
  HttpDownloadError,
  HttpDownloadService,
  type FetchFn,
  type SleepFn,
} from '../../src/ingestion/http-download.service.js';

function createStreamResponse(
  chunks: readonly Uint8Array[],
  init: ResponseInit & { url?: string } = {},
): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });

  const response = new Response(stream, init);
  if (init.url) {
    Object.defineProperty(response, 'url', {
      value: init.url,
      configurable: true,
    });
  }
  return response;
}

describe('HttpDownloadService', () => {
  const targetUrl = 'https://datosabiertos.malaga.eu/recursos/test.geojson';

  it('descarga correctamente en el primer intento extrayendo metadatos HTTP', async () => {
    const payload = Buffer.from(
      '{"type":"FeatureCollection","features":[]}',
      'utf8',
    );
    const lastModifiedHeader = 'Sat, 06 Dec 2026 10:00:00 GMT';

    const fetchMock = vi.fn<FetchFn>().mockResolvedValue(
      createStreamResponse([payload], {
        status: 200,
        headers: {
          'content-type': 'application/geo+json; charset=utf-8',
          'last-modified': lastModifiedHeader,
          etag: '"abc123"',
        },
        url: 'https://datosabiertos.malaga.eu/recursos/final.geojson',
      }),
    );
    const sleepMock = vi.fn<SleepFn>().mockResolvedValue(undefined);

    const service = new HttpDownloadService({
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      randomFn: () => 0,
    });

    const result = await service.fetchBuffer({
      url: targetUrl,
      headers: { api_key: 'secreto' },
    });

    expect(result.buffer.toString('utf8')).toBe(payload.toString('utf8'));
    expect(result.status).toBe(200);
    expect(result.contentType).toBe('application/geo+json; charset=utf-8');
    expect(result.lastModified?.toISOString()).toBe('2026-12-06T10:00:00.000Z');
    expect(result.etag).toBe('"abc123"');
    expect(result.attempts).toBe(1);
    expect(result.finalUrl).toBe(
      'https://datosabiertos.malaga.eu/recursos/final.geojson',
    );
    expect(sleepMock).not.toHaveBeenCalled();

    const firstCallInit = fetchMock.mock.calls[0]?.[1];
    expect(firstCallInit?.headers).toMatchObject({
      api_key: 'secreto',
    });
  });

  it('reintenta ante HTTP 429 respetando la cabecera Retry-After en segundos', async () => {
    const fetchMock = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(
        new Response('Demasiadas peticiones', {
          status: 429,
          headers: { 'retry-after': '2' },
        }),
      )
      .mockResolvedValueOnce(
        createStreamResponse([Buffer.from('ok', 'utf8')], {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        }),
      );
    const sleepMock = vi.fn<SleepFn>().mockResolvedValue(undefined);

    const service = new HttpDownloadService({
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      randomFn: () => 0,
    });

    const result = await service.fetchBuffer({
      url: targetUrl,
      baseDelayMs: 100,
    });

    expect(result.status).toBe(200);
    expect(result.attempts).toBe(2);
    expect(result.buffer.toString('utf8')).toBe('ok');
    expect(sleepMock).toHaveBeenCalledTimes(1);
    expect(sleepMock).toHaveBeenCalledWith(2000);
  });

  it('reintenta ante HTTP 503 con backoff exponencial hasta tener exito', async () => {
    const fetchMock = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(new Response('No disponible', { status: 503 }))
      .mockResolvedValueOnce(new Response('Error interno', { status: 500 }))
      .mockResolvedValueOnce(
        createStreamResponse([Buffer.from('recuperado', 'utf8')], {
          status: 200,
        }),
      );
    const sleepMock = vi.fn<SleepFn>().mockResolvedValue(undefined);

    const service = new HttpDownloadService({
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      randomFn: () => 0,
    });

    const result = await service.fetchBuffer({
      url: targetUrl,
      baseDelayMs: 200,
      maxRetries: 3,
    });

    expect(result.attempts).toBe(3);
    expect(result.buffer.toString('utf8')).toBe('recuperado');
    expect(sleepMock).toHaveBeenNthCalledWith(1, 200);
    expect(sleepMock).toHaveBeenNthCalledWith(2, 400);
  });

  it('reintenta ante errores de red y lanza HttpDownloadError al agotar maxRetries', async () => {
    const fetchMock = vi
      .fn<FetchFn>()
      .mockRejectedValue(new TypeError('fetch failed'));
    const sleepMock = vi.fn<SleepFn>().mockResolvedValue(undefined);

    const service = new HttpDownloadService({
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      randomFn: () => 0,
    });

    await expect(
      service.fetchBuffer({
        url: targetUrl,
        maxRetries: 2,
        baseDelayMs: 50,
      }),
    ).rejects.toMatchObject({
      name: 'HttpDownloadError',
      statusCode: null,
      attempts: 3,
      url: targetUrl,
      retryable: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(sleepMock).toHaveBeenCalledTimes(2);
    expect(sleepMock).toHaveBeenNthCalledWith(1, 50);
    expect(sleepMock).toHaveBeenNthCalledWith(2, 100);
  });

  it('falla rapidamente sin reintentar ante HTTP 401 y HTTP 404', async () => {
    for (const status of [400, 401, 403, 404]) {
      const fetchMock = vi
        .fn<FetchFn>()
        .mockResolvedValue(new Response('Error cliente', { status }));
      const sleepMock = vi.fn<SleepFn>().mockResolvedValue(undefined);

      const service = new HttpDownloadService({
        fetchFn: fetchMock,
        sleepFn: sleepMock,
        randomFn: () => 0,
      });

      let caught: unknown = null;
      try {
        await service.fetchBuffer({ url: targetUrl, maxRetries: 3 });
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(HttpDownloadError);
      const downloadError = caught as HttpDownloadError;
      expect(downloadError.statusCode).toBe(status);
      expect(downloadError.attempts).toBe(1);
      expect(downloadError.retryable).toBe(false);
      expect(downloadError.url).toBe(targetUrl);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sleepMock).not.toHaveBeenCalled();
    }
  });

  it('aborta la lectura en streaming si el cuerpo excede maxBytes sin reintentar', async () => {
    const chunkA = Buffer.alloc(60, 65);
    const chunkB = Buffer.alloc(60, 66);

    const fetchMock = vi
      .fn<FetchFn>()
      .mockResolvedValue(
        createStreamResponse([chunkA, chunkB], { status: 200 }),
      );
    const sleepMock = vi.fn<SleepFn>().mockResolvedValue(undefined);

    const service = new HttpDownloadService({
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      randomFn: () => 0,
    });

    await expect(
      service.fetchBuffer({
        url: targetUrl,
        maxBytes: 100,
        maxRetries: 3,
      }),
    ).rejects.toMatchObject({
      name: 'HttpDownloadError',
      statusCode: 200,
      attempts: 1,
      retryable: false,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sleepMock).not.toHaveBeenCalled();
  });

  it('aborta la peticion si supera timeoutMs y reintenta segun maxRetries', async () => {
    const fetchMock = vi.fn<FetchFn>().mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error('Falta AbortSignal'));
            return;
          }
          const onAbort = () => {
            reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
          };
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener('abort', onAbort, { once: true });
        }),
    );
    const sleepMock = vi.fn<SleepFn>().mockResolvedValue(undefined);

    const service = new HttpDownloadService({
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      randomFn: () => 0,
    });

    await expect(
      service.fetchBuffer({
        url: targetUrl,
        timeoutMs: 25,
        maxRetries: 1,
        baseDelayMs: 10,
      }),
    ).rejects.toMatchObject({
      name: 'HttpDownloadError',
      statusCode: null,
      attempts: 2,
      retryable: true,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleepMock).toHaveBeenCalledTimes(1);
  });
});
