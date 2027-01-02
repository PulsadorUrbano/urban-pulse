import { afterEach, expect, it, vi } from 'vitest';

import { fetchWithTimeout, readJson, RequestTimeoutError } from '../../services/http';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function abortableFetch() {
  return vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
  }));
}

it('propaga la cancelación del llamador sin convertirla en timeout', async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  vi.stubGlobal('fetch', abortableFetch());
  const request = fetchWithTimeout('/api/incidents/map', { signal: controller.signal }).catch((error: unknown) => error);
  controller.abort();
  await vi.runAllTimersAsync();
  expect(await request).toBe(controller.signal.reason);
});

it('no inicia una petición que ya está cancelada', async () => {
  const controller = new AbortController();
  controller.abort();
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  await expect(fetchWithTimeout('/api/incidents/map', { signal: controller.signal }))
    .rejects.toBe(controller.signal.reason);
  expect(fetchMock).not.toHaveBeenCalled();
});

it('mantiene el timeout para una petición que no responde', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', abortableFetch());
  const request = fetchWithTimeout('/api/incidents/map', {}, 25);
  const rejected = expect(request).rejects.toBeInstanceOf(RequestTimeoutError);
  await vi.advanceTimersByTimeAsync(25);
  await rejected;
  expect(vi.getTimerCount()).toBe(0);
});

it('retira el temporizador tras las cabeceras y permite cancelar todavía la lectura del cuerpo', async () => {
  vi.useFakeTimers();
  const controller = new AbortController();
  const response = new Response('ok');
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  await expect(fetchWithTimeout('/api/incidents/map', { signal: controller.signal })).resolves.toBe(response);
  expect(vi.getTimerCount()).toBe(0);
  controller.abort();
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  expect(fetchMock.mock.calls[0][1].signal.reason).toBe(controller.signal.reason);
});

it('conserva los fallos de red originales', async () => {
  const error = new TypeError('Failed to fetch');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));
  await expect(fetchWithTimeout('/api/incidents/map')).rejects.toBe(error);
});

it('vence el presupuesto total si las cabeceras llegan pero el cuerpo se bloquea', async () => {
  vi.useFakeTimers();
  const response = new Response(new ReadableStream());
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));
  const result = await fetchWithTimeout('/api/incidents', {}, 25);
  const request = readJson(result, (value): value is string => typeof value === 'string', 'GET /incidents');
  const rejected = expect(request).rejects.toBeInstanceOf(RequestTimeoutError);
  await vi.advanceTimersByTimeAsync(25);
  await rejected;
  expect(vi.getTimerCount()).toBe(0);
});
