import type { DependencyList } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useIncidentMerge } from '../../hooks/use-incident-merge';
import { IncidentAccessError, IncidentConflictError } from '../../services/incident.service';
import type { DuplicateCandidate, MergeResult } from '../../types/incident-group';
import { createHookHarness, deferred, flushPromises } from './hook-harness';

const mocks = vi.hoisted(() => ({ useState: vi.fn(), useEffect: vi.fn(), useRef: vi.fn(), fetch: vi.fn(), merge: vi.fn() }));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(), useState: mocks.useState, useEffect: mocks.useEffect, useRef: mocks.useRef,
}));
vi.mock('../../services/incident.service', async (original) => ({
  ...await original<typeof import('../../services/incident.service')>(), fetchIncidentById: mocks.fetch,
}));
vi.mock('../../services/incident-group.service', () => ({ mergeIncidents: mocks.merge }));

const base = { title: 'Farola', status: 'reported' as const, priority: 'low' as const, createdAt: '2027-01-01T10:00:00Z' };
const candidate: DuplicateCandidate = {
  principal: { ...base, id: 'a' },
  child: { ...base, id: 'b' },
  reasons: { sameUrbanAsset: true, sameCategory: true, distanceMeters: 1, hoursApart: 1, textSimilarity: 1 },
};
const result: MergeResult = { principal: { ...base, id: 'a', version: 2 }, child: { ...base, id: 'b', version: 8 } };
const onMerged = vi.fn();
const onLogout = vi.fn();
let harness: ReturnType<typeof createHookHarness>;
const render = () => harness.render(() => useIncidentMerge({ candidate, token: 'jwt', onMerged, onLogout }));

async function settle() {
  for (let turn = 0; turn < 4; turn++) await flushPromises();
  return render();
}

beforeEach(() => {
  vi.resetAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useRef.mockImplementation((initial: unknown) => harness.useMemo(() => ({ current: initial }), [] as DependencyList));
  mocks.fetch.mockImplementation((id: string) => Promise.resolve({ ...base, id, version: id === 'a' ? 1 : 7 }));
});
afterEach(() => harness.unmount());

it('no permite unir sin motivo y evita el doble envío', async () => {
  render();
  expect((await settle()).canSubmit).toBe(false);
  await render().submit();
  expect(mocks.merge).not.toHaveBeenCalled();

  render().setReason('  Mismo problema ');
  const pending = deferred<MergeResult>();
  mocks.merge.mockReturnValueOnce(pending.promise);
  const ready = render();
  expect(ready.canSubmit).toBe(true);
  const first = ready.submit();
  await ready.submit();
  expect(mocks.merge).toHaveBeenCalledExactlyOnceWith('a', {
    childId: 'b', expectedVersion: 1, expectedChildVersion: 7, reason: 'Mismo problema',
  }, 'jwt');
  pending.resolve(result);
  await first;
  expect(onMerged).toHaveBeenCalledWith(result);
});

it('respeta la principal elegida', async () => {
  render();
  (await settle()).setPrincipalId('b');
  render().setReason('Motivo');
  mocks.merge.mockResolvedValueOnce(result);
  await render().submit();
  expect(mocks.merge.mock.calls[0]).toEqual(['b', {
    childId: 'a', expectedVersion: 7, expectedChildVersion: 1, reason: 'Motivo',
  }, 'jwt']);
});

it('tras un conflicto conserva el motivo y recarga las versiones', async () => {
  render();
  (await settle()).setReason('Motivo');
  mocks.merge.mockRejectedValueOnce(new IncidentConflictError('Ha cambiado'));
  await render().submit();
  expect(render()).toMatchObject({ error: 'Ha cambiado', saving: false });
  expect(onMerged).not.toHaveBeenCalled();

  render().reload();
  expect(render().loading).toBe(true);
  expect(await settle()).toMatchObject({ error: null, reason: 'Motivo', canSubmit: true });
  expect(mocks.fetch).toHaveBeenCalledTimes(4);
});

it('cierra la sesión si caduca al cargar o al unir', async () => {
  mocks.fetch.mockRejectedValueOnce(new IncidentAccessError(401, 'Sesión caducada'));
  render();
  await settle();
  expect(onLogout).toHaveBeenCalledOnce();

  render().reload();
  render();
  (await settle()).setReason('Motivo');
  mocks.merge.mockRejectedValueOnce(new IncidentAccessError(401, 'Sesión caducada'));
  await render().submit();
  expect(onLogout).toHaveBeenCalledTimes(2);
});
