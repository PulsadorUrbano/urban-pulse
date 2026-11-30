import type { DependencyList } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useMapIncidents } from '../../hooks/use-map-incidents';
import type { IncidentMapFilters, IncidentMapResponse, IncidentMapViewport } from '../../types/incident-map';
import type { BackendUser, SessionUser } from '../../types/user';
import { createHookHarness, deferred, flushPromises } from './hook-harness';

const mocks = vi.hoisted(() => ({
  useState: vi.fn(), useMemo: vi.fn(), useEffect: vi.fn(), useRef: vi.fn(), useCallback: vi.fn(),
  fetchMapIncidents: vi.fn(),
}));
vi.mock('react', () => ({
  useState: mocks.useState, useMemo: mocks.useMemo, useEffect: mocks.useEffect,
  useRef: mocks.useRef, useCallback: mocks.useCallback,
}));
vi.mock('../../services/incident-map.service', () => ({ fetchMapIncidents: mocks.fetchMapIncidents }));

const admin: BackendUser = {
  id: 'operador', role: 'admin', source: 'backend', username: 'operador', email: 'operador@example.test', phone: null,
};
const viewport: IncidentMapViewport = { bbox: [-4.5, 36.6, -4.3, 36.8], zoom: 13 };
const response: IncidentMapResponse = {
  mode: 'clusters', limit: 500, truncated: false,
  items: [{ type: 'cluster', id: 'grid:13:ejemplo', latitude: 36.7, longitude: -4.4, count: 2,
    bbox: [-4.41, 36.69, -4.39, 36.71] }],
};
let harness: ReturnType<typeof createHookHarness>;

function render(
  user: SessionUser | null = admin,
  token: string | null = 'token',
  view: typeof viewport | null = viewport,
  filters: IncidentMapFilters = {},
) {
  return harness.render(() => useMapIncidents(user, token, view, filters));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useMemo.mockImplementation(harness.useMemo);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useRef.mockImplementation((initial: unknown) => harness.useMemo(() => ({ current: initial }), []));
  mocks.useCallback.mockImplementation((callback: unknown, dependencies: DependencyList) => (
    harness.useMemo(() => callback, dependencies)
  ));
  mocks.fetchMapIncidents.mockReset().mockResolvedValue(response);
});

afterEach(() => {
  harness.unmount();
  vi.useRealTimers();
});

it.each(['admin', 'administrative'] as const)('carga inicialmente sin demora para %s', async (role) => {
  let result = render({ ...admin, role });
  expect(result.loading).toBe(true);
  expect(result.data).toBeNull();
  expect(mocks.fetchMapIncidents).toHaveBeenCalledExactlyOnceWith('token', {
    ...viewport, filters: { status: undefined, priority: undefined, categoryId: undefined, from: undefined, to: undefined },
  }, expect.any(AbortSignal));
  await flushPromises();
  result = render({ ...admin, role });
  expect(result.data).toEqual(response);
  expect(result.loading).toBe(false);
  expect(result.error).toBeNull();
});

it.each<[SessionUser | null, string | null]>([
  [null, 'token'], [admin, null], [admin, ' '],
  [{ ...admin, role: 'analyst' }, 'token'], [{ ...admin, role: 'department' }, 'token'],
  [{ ...admin, role: 'team' }, 'token'], [{ ...admin, role: 'technician' }, 'token'],
  [{ ...admin, role: 'civic' }, 'token'],
  [{ ...admin, source: 'mock', fullName: 'Operador de ejemplo' }, 'token'],
])('no consulta sin sesión administrativa real: %j', (user, token) => {
  const result = render(user, token);
  result.reload();
  result.retry();
  expect(result.data).toBeNull();
  expect(result.loading).toBe(false);
  expect(result.error).toBeNull();
  expect(mocks.fetchMapIncidents).not.toHaveBeenCalled();
});

it('espera a disponer de una zona y no recarga por objetos equivalentes', async () => {
  expect(render(admin, 'token', null).loading).toBe(false);
  expect(mocks.fetchMapIncidents).not.toHaveBeenCalled();
  render();
  await flushPromises();
  render({ ...admin }, 'token', { ...viewport, bbox: [...viewport.bbox] });
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
});

it('espera 300 ms desde el último movimiento y oculta los datos de la zona anterior', async () => {
  render();
  await flushPromises();
  let result = render(admin, 'token', { ...viewport, zoom: 14 });
  expect(result.data).toBeNull();
  expect(result.loading).toBe(true);
  await vi.advanceTimersByTimeAsync(200);
  render(admin, 'token', { ...viewport, zoom: 15 });
  await vi.advanceTimersByTimeAsync(299);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(2);
  expect(mocks.fetchMapIncidents.mock.calls[1][1].zoom).toBe(15);
  result = render(admin, 'token', { ...viewport, zoom: 15 });
  expect(result.loading).toBe(false);
});

it.each<IncidentMapFilters>([
  { status: 'validated' }, { priority: 'high' }, { categoryId: 'categoría-1' },
  { from: '2026-11-01' }, { to: '2026-11-30' },
])('un cambio de filtro consulta inmediatamente la última zona y retira el debounce: %j', async (filters) => {
  render();
  await flushPromises();
  const moved = { ...viewport, bbox: [-4.6, 36.6, -4.4, 36.8] as const };
  render(admin, 'token', moved);
  render(admin, 'token', moved, filters);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(2);
  expect(mocks.fetchMapIncidents.mock.calls[1][1]).toMatchObject({ ...moved, filters });
  await vi.advanceTimersByTimeAsync(500);
  render(admin, 'token', moved, { ...filters });
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(2);
});

it('no consulta por cambiar solo el orden del listado', async () => {
  render();
  await flushPromises();
  const listFilters = { order: 'oldest', priority: undefined };
  render(admin, 'token', viewport, listFilters);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
});

it('aborta una consulta anterior y descarta su respuesta aunque el servicio ignore la señal', async () => {
  const old = deferred<IncidentMapResponse>();
  const latest = { ...response, truncated: true };
  mocks.fetchMapIncidents.mockReturnValueOnce(old.promise).mockResolvedValueOnce(latest);
  render();
  const oldSignal: AbortSignal = mocks.fetchMapIncidents.mock.calls[0][2];
  render(admin, 'token', viewport, { priority: 'high' });
  expect(oldSignal.aborted).toBe(true);
  await flushPromises();
  old.resolve(response);
  await flushPromises();
  const result = render(admin, 'token', viewport, { priority: 'high' });
  expect(result.data).toEqual(latest);
  expect(result.error).toBeNull();
});

it('un rechazo antiguo no sustituye un resultado nuevo ni muestra la cancelación como error', async () => {
  const old = deferred<IncidentMapResponse>();
  mocks.fetchMapIncidents.mockReturnValueOnce(old.promise);
  render();
  render(admin, 'token', viewport, { status: 'assigned' });
  await flushPromises();
  old.reject(new DOMException('Consulta cancelada', 'AbortError'));
  await flushPromises();
  const result = render(admin, 'token', viewport, { status: 'assigned' });
  expect(result.data).toEqual(response);
  expect(result.error).toBeNull();
  expect(result.loading).toBe(false);
});

it('muestra el fallo y reintenta únicamente la consulta vigente por acción explícita', async () => {
  mocks.fetchMapIncidents.mockRejectedValueOnce(new Error('Permisos insuficientes'));
  render();
  await flushPromises();
  let result = render();
  expect(result.error).toBe('Permisos insuficientes');
  expect(result.loading).toBe(false);
  expect(result.data).toBeNull();
  await vi.advanceTimersByTimeAsync(2000);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
  result.retry();
  result = render();
  expect(result.error).toBeNull();
  expect(result.loading).toBe(true);
  await flushPromises();
  result = render();
  expect(result.data).toEqual(response);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(2);
});

it('ofrece un mensaje comprensible ante un fallo desconocido y no sustituye datos con mock', async () => {
  mocks.fetchMapIncidents.mockRejectedValueOnce('fallo sin objeto Error');
  render();
  await flushPromises();
  expect(render().error).toBe('No se pudo cargar el mapa de incidencias.');
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
});

it('retry no duplica una consulta en curso ni recarga un resultado correcto', async () => {
  let result = render();
  result.retry();
  render();
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
  await flushPromises();
  result = render();
  result.retry();
  render();
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
});

it('reload puede refrescar la zona más reciente sin esperar al debounce', async () => {
  render();
  await flushPromises();
  const moved = { ...viewport, zoom: 16 };
  let result = render(admin, 'token', moved);
  result.reload();
  result = render(admin, 'token', moved);
  expect(result.loading).toBe(true);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(500);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(2);
});

it.each(['token', 'usuario'] as const)('cambiar %s oculta y descarta los datos de la sesión anterior', async (change) => {
  const old = deferred<IncidentMapResponse>();
  mocks.fetchMapIncidents.mockReturnValueOnce(old.promise);
  render();
  const user = change === 'usuario' ? { ...admin, id: 'otro-operador' } : admin;
  const token = change === 'token' ? 'token-nuevo' : 'token';
  let result = render(user, token);
  expect(result.data).toBeNull();
  await flushPromises();
  old.resolve({ ...response, truncated: true });
  await flushPromises();
  result = render(user, token);
  expect(result.data).toEqual(response);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(2);
});

it('cerrar sesión o perder el rol cancela y oculta los resultados inmediatamente', async () => {
  render();
  await flushPromises();
  const signal: AbortSignal = mocks.fetchMapIncidents.mock.calls[0][2];
  const result = render({ ...admin, role: 'analyst' });
  expect(signal.aborted).toBe(true);
  expect(result.data).toBeNull();
  expect(result.loading).toBe(false);
  expect(result.error).toBeNull();
  render(null, null);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
});

it('desmontar elimina el debounce y aborta las consultas pendientes', async () => {
  const pending = deferred<IncidentMapResponse>();
  mocks.fetchMapIncidents.mockReturnValueOnce(pending.promise);
  render();
  const signal: AbortSignal = mocks.fetchMapIncidents.mock.calls[0][2];
  render(admin, 'token', { ...viewport, zoom: 14 });
  expect(signal.aborted).toBe(true);
  harness.unmount();
  await vi.advanceTimersByTimeAsync(1000);
  expect(mocks.fetchMapIncidents).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
  pending.resolve(response);
  await flushPromises();
});
