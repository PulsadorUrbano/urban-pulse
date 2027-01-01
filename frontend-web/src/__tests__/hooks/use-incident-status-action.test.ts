import type { DependencyList } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useIncidentStatusAction } from '../../hooks/use-incident-status-action';
import { loadMockAssignment, MOCK_INCIDENT_ID } from '../../mocks/assignment-mock';
import { IncidentAccessError, IncidentConflictError } from '../../services/incident.service';
import type { IncidentDetail } from '../../types/incident';
import type { BackendUser } from '../../types/user';
import { createHookHarness, deferred } from './hook-harness';

const mocks = vi.hoisted(() => ({ useState: vi.fn(), useEffect: vi.fn(), useRef: vi.fn(), change: vi.fn() }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(),
  useState: mocks.useState, useEffect: mocks.useEffect, useRef: mocks.useRef,
}));
vi.mock('../../services/incident.service', async (original) => ({
  ...await original<typeof import('../../services/incident.service')>(), changeIncidentStatus: mocks.change,
}));
const user: BackendUser = { id: 'tech', username: 'tech', email: 'tech@example.test', phone: null, role: 'technician', source: 'backend' };
const incident: IncidentDetail = { ...loadMockAssignment(MOCK_INCIDENT_ID).incident, status: 'assigned', technicianId: user.id, teamId: 'team' };
const onSaved = vi.fn();
const onLogout = vi.fn();
let harness: ReturnType<typeof createHookHarness>;
function render(detail = incident, account = user) {
  return harness.render(() => useIncidentStatusAction({ user: account, incident: detail, token: 'token-tecnico', onSaved, onLogout }));
}
function enterCause(detail = incident, account = user) {
  render(detail, account).setCause('  Reparación comprobada  ');
  return render(detail, account);
}
beforeEach(() => {
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useRef.mockImplementation((initial: unknown) => harness.useMemo(() => ({ current: initial }), [] as DependencyList));
});
afterEach(() => harness.unmount());

it('no envía una causa vacía ni permite que otro técnico modifique la incidencia', async () => {
  await render().submit();
  await enterCause(incident, { ...user, id: 'otro' }).submit();
  expect(mocks.change).not.toHaveBeenCalled();
});

it('envía las dos etapas con el JWT técnico, impide doble envío y usa los datos confirmados', async () => {
  const pending = deferred<IncidentDetail>();
  mocks.change.mockReturnValueOnce(pending.promise);
  const action = enterCause();
  const request = action.submit();
  await action.submit();
  expect(mocks.change).toHaveBeenCalledExactlyOnceWith(incident.id, { status: 'in_progress', cause: 'Reparación comprobada' }, 'token-tecnico');
  const working = { ...incident, status: 'in_progress' as const };
  pending.resolve(working);
  await request;
  expect(onSaved).toHaveBeenCalledWith(working);
  const resolved = { ...incident, status: 'resolved' as const };
  mocks.change.mockResolvedValueOnce(resolved);
  await enterCause(working).submit();
  expect(mocks.change).toHaveBeenLastCalledWith(incident.id, { status: 'resolved', cause: 'Reparación comprobada' }, 'token-tecnico');
  expect(onSaved).toHaveBeenLastCalledWith(resolved);
});

it.each([new IncidentConflictError('Cambió el estado'), new IncidentAccessError(403, 'Acción denegada'), new Error('Sin conexión')])(
  'no anuncia éxito y exige recargar ante %s', async (error) => {
    mocks.change.mockRejectedValueOnce(error);
    await enterCause().submit();
    const result = render();
    expect(result.error).toBe(error.message);
    expect(result.requiresReload).toBe(true);
    expect(result.saved).toBe(false);
    await result.submit();
    expect(mocks.change).toHaveBeenCalledTimes(1);
    expect(onSaved).not.toHaveBeenCalled();
  },
);

it('cierra sesión ante 401', async () => {
  mocks.change.mockRejectedValueOnce(new IncidentAccessError(401, 'Caducada'));
  await enterCause().submit();
  expect(onLogout).toHaveBeenCalledOnce();
  expect(onSaved).not.toHaveBeenCalled();
});

it('ignora una respuesta tardía después de desmontar el expediente', async () => {
  const pending = deferred<IncidentDetail>();
  mocks.change.mockReturnValueOnce(pending.promise);
  const request = enterCause().submit();
  harness.unmount();
  pending.resolve({ ...incident, status: 'in_progress' });
  await request;
  expect(onSaved).not.toHaveBeenCalled();
});
