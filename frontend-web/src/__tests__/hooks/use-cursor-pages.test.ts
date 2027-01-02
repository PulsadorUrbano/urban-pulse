import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useCursorPages } from '../../hooks/use-cursor-pages';
import { IncidentAccessError } from '../../services/incident.service';
import type { CursorPage } from '../../types/incident-group';
import { createHookHarness, deferred, flushPromises } from './hook-harness';

const mocks = vi.hoisted(() => ({ useState: vi.fn(), useEffect: vi.fn() }));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(), useState: mocks.useState, useEffect: mocks.useEffect,
}));

type Row = { id: string };
const keyOf = (row: Row) => row.id;
const load = vi.fn<(cursor: string | undefined, signal: AbortSignal) => Promise<CursorPage<Row>>>();
let harness: ReturnType<typeof createHookHarness>;
const render = () => harness.render(() => useCursorPages(load, keyOf));

beforeEach(() => {
  load.mockReset();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
});
afterEach(() => harness.unmount());

it('añade páginas sin repetir filas', async () => {
  load.mockResolvedValueOnce({ items: [{ id: '1' }, { id: '2' }], nextCursor: 'c' });
  expect(render().loading).toBe(true);
  await flushPromises();
  expect(render()).toMatchObject({ loading: false, hasMore: true });

  load.mockResolvedValueOnce({ items: [{ id: '2' }, { id: '3' }], nextCursor: null });
  render().loadMore();
  expect(render()).toMatchObject({ loading: true, items: [{ id: '1' }, { id: '2' }] });
  expect(load.mock.calls[1][0]).toBe('c');
  await flushPromises();
  expect(render()).toMatchObject({ hasMore: false, items: [{ id: '1' }, { id: '2' }, { id: '3' }] });
});

it('conserva lo cargado si falla la página siguiente y reintenta esa misma', async () => {
  load.mockResolvedValueOnce({ items: [{ id: '1' }], nextCursor: 'c' });
  render();
  await flushPromises();
  load.mockRejectedValueOnce(new Error('Sin conexión'));
  render().loadMore();
  render();
  await flushPromises();
  await flushPromises();
  expect(render()).toMatchObject({ items: [{ id: '1' }], error: 'Sin conexión' });

  load.mockResolvedValueOnce({ items: [{ id: '2' }], nextCursor: null });
  render().retry();
  render();
  await flushPromises();
  expect(load.mock.calls[2][0]).toBe('c');
  expect(render()).toMatchObject({ error: null, items: [{ id: '1' }, { id: '2' }] });
});

it('informa de un rechazo de acceso', async () => {
  load.mockRejectedValueOnce(new IncidentAccessError(401, 'Sesión caducada'));
  render();
  await flushPromises();
  await flushPromises();
  expect(render().accessStatus).toBe(401);
});

it.each([401, 403] as const)('retira lo cargado y el cursor si otra página responde %i', async (status) => {
  load.mockResolvedValueOnce({ items: [{ id: '1' }], nextCursor: 'c' });
  render();
  await flushPromises();
  load.mockRejectedValueOnce(new IncidentAccessError(status, 'Acceso denegado'));
  render().loadMore();
  render();
  await flushPromises();
  await flushPromises();
  expect(render()).toMatchObject({ items: [], hasMore: false, accessStatus: status, error: 'Acceso denegado' });

  render().loadMore();
  render();
  expect(load).toHaveBeenCalledTimes(2);

  // Reintentar empieza de nuevo, sin el cursor anterior.
  load.mockResolvedValueOnce({ items: [{ id: '1' }], nextCursor: null });
  render().retry();
  render();
  await flushPromises();
  expect(load.mock.calls[2][0]).toBeUndefined();
  expect(render()).toMatchObject({ items: [{ id: '1' }], accessStatus: null });
});

it('al recargar descarta una respuesta anterior que llega tarde', async () => {
  const late = deferred<CursorPage<Row>>();
  load.mockReturnValueOnce(late.promise);
  render().reload();
  load.mockResolvedValueOnce({ items: [{ id: 'nueva' }], nextCursor: null });
  render();
  await flushPromises();
  late.resolve({ items: [{ id: 'antigua' }], nextCursor: null });
  await flushPromises();
  expect(render().items).toEqual([{ id: 'nueva' }]);
});
