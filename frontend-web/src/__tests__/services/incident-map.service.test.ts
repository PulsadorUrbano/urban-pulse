import { afterEach, expect, it, vi } from 'vitest';

import { BackendContractError } from '../../services/http';
import { fetchMapIncidents } from '../../services/incident-map.service';
import { BackendUnavailableError } from '../../services/incident.service';

const ID = '00000000-0000-4000-8000-000000000001';
const query = { bbox: [-4.5, 36.6, -4.3, 36.8] as const, zoom: 16 };
const point = {
  type: 'point', id: ID, title: 'Farola apagada', status: 'reported', priority: 'high',
  categoryId: null, latitude: 36.7213, longitude: -4.4214, createdAt: '2026-11-30T10:00:00.000Z',
};
const cluster = {
  type: 'cluster', id: 'grid:12:-4.4165:36.7163', latitude: 36.718, longitude: -4.419,
  count: 24, bbox: [-4.425, 36.710, -4.410, 36.725],
};
const points = { mode: 'points', items: [point], limit: 500, truncated: false };
const clusters = { mode: 'clusters', items: [cluster], limit: 500, truncated: false };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it('envía zona, zoom y JWT sin pedir el listado ni los detalles', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse(points));
  vi.stubGlobal('fetch', fetchMock);
  await expect(fetchMapIncidents('token-prueba', query)).resolves.toEqual(points);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  const parsed = new URL(url, 'http://localhost');
  expect(parsed.pathname).toBe('/api/incidents/map');
  expect(Object.fromEntries(parsed.searchParams)).toEqual({ bbox: '-4.5,36.6,-4.3,36.8', zoom: '16' });
  expect(init).toMatchObject({ method: 'GET', headers: { Authorization: 'Bearer token-prueba' } });
  expect(init.body).toBeUndefined();
});

it('serializa solo los filtros permitidos aunque reciba criterios del listado', async () => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ...points, limit: 1000 }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('VITE_BACKEND_URL', 'https://api.example.test/');
  const filters = {
    status: 'validated' as const, priority: 'medium' as const, categoryId: ID,
    from: '2026-11-01', to: '2026-11-30', order: 'oldest', cursor: 'cursor-listado',
  };
  await fetchMapIncidents('token', { ...query, zoom: 16.5, limit: 1000, filters });
  const url = new URL(fetchMock.mock.calls[0][0]);
  expect(url.origin + url.pathname).toBe('https://api.example.test/incidents/map');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    bbox: '-4.5,36.6,-4.3,36.8', zoom: '16.5', limit: '1000', status: 'validated', priority: 'medium',
    categoryId: ID, from: '2026-11-01', to: '2026-11-30',
  });
});

it.each([points, clusters, { ...points, items: [], truncated: false },
  { ...clusters, items: [], truncated: false }, { ...points, truncated: true },
  { ...clusters, items: [{ ...cluster, count: 1, bbox: [-4.419, 36.718, -4.419, 36.718] }] },
  { ...points, items: [{ ...point, latitude: 0, longitude: 0, categoryId: ID }] },
])('admite respuestas del contrato y límites coincidentes: %j', async (body) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(body)));
  await expect(fetchMapIncidents('token', query)).resolves.toEqual(body);
});

it.each([
  {}, { ...points, mode: 'unknown' }, { ...points, items: [cluster] }, { ...clusters, items: [point] },
  { ...points, truncated: 'false' }, { ...points, limit: 0 }, { ...points, limit: 1001 },
  { ...points, limit: 1, items: [point, point] },
  { ...points, items: [{ ...point, id: 'inválido' }] },
  { ...points, items: [{ ...point, status: 'unknown' }] },
  { ...points, items: [{ ...point, priority: 'urgent' }] },
  { ...points, items: [{ ...point, categoryId: 'inválida' }] },
  { ...points, items: [{ ...point, latitude: null }] },
  { ...points, items: [{ ...point, latitude: 91 }] },
  { ...points, items: [{ ...point, longitude: -181 }] },
  { ...points, items: [{ ...point, createdAt: '2026-02-30T10:00:00.000Z' }] },
  { ...clusters, items: [{ ...cluster, id: '' }] },
  { ...clusters, items: [{ ...cluster, count: 0 }] },
  { ...clusters, items: [{ ...cluster, count: 1.5 }] },
  { ...clusters, items: [{ ...cluster, bbox: [-4, 36, -5, 37] }] },
  { ...clusters, items: [{ ...cluster, bbox: [-181, 36, -4, 37] }] },
])('rechaza respuestas inconsistentes sin representar datos inválidos: %j', async (body) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(body)));
  await expect(fetchMapIncidents('token', query)).rejects.toBeInstanceOf(BackendContractError);
});

it('rechaza JSON ilegible', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('no es JSON')));
  await expect(fetchMapIncidents('token', query)).rejects.toBeInstanceOf(BackendContractError);
});

it.each([400, 401, 403])('propaga el rechazo %i sin fallback ni reintento', async (status) => {
  const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ message: 'Consulta rechazada' }, status));
  vi.stubGlobal('fetch', fetchMock);
  await expect(fetchMapIncidents('token', query)).rejects.toThrow('Consulta rechazada');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it.each([502, 503, 504])('traduce %i a indisponibilidad del backend', async (status) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({}, status)));
  await expect(fetchMapIncidents('token', query)).rejects.toBeInstanceOf(BackendUnavailableError);
});

it('traduce un fallo de red sin simular datos', async () => {
  const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', fetchMock);
  await expect(fetchMapIncidents('token', query)).rejects.toBeInstanceOf(BackendUnavailableError);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('no hace peticiones sin token', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  await expect(fetchMapIncidents(' ', query)).rejects.toThrow('sesión');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('conserva el motivo de cancelación y no lo convierte en indisponibilidad', async () => {
  const controller = new AbortController();
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
  })));
  const request = fetchMapIncidents('token', query, controller.signal);
  controller.abort();
  await expect(request).rejects.toBe(controller.signal.reason);
});

it('distingue timeout de cancelación voluntaria', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
  })));
  const request = fetchMapIncidents('token', query);
  const rejected = expect(request).rejects.toThrow('tardó demasiado');
  await vi.runAllTimersAsync();
  await rejected;
});

it('mantiene la cancelación al leer el cuerpo JSON', async () => {
  const controller = new AbortController();
  let notifyReading!: () => void;
  const reading = new Promise<void>((resolve) => { notifyReading = resolve; });
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
    const response = jsonResponse(points);
    vi.spyOn(response, 'json').mockImplementation(() => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      notifyReading();
    }));
    return Promise.resolve(response);
  }));
  const request = fetchMapIncidents('token', query, controller.signal);
  await reading;
  controller.abort();
  await expect(request).rejects.toBe(controller.signal.reason);
});
