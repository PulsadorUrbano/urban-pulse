import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DependencyList } from 'react';
import { useIncidentValidation } from '../../hooks/use-incident-validation';
import { loadMockAssignment, MOCK_INCIDENT_ID } from '../../mocks/assignment-mock';
import type { IncidentDetail } from '../../types/incident';
import { createHookHarness, deferred, flushPromises } from './hook-harness';

const mocks = vi.hoisted(() => ({ state: vi.fn(), effect: vi.fn(), ref: vi.fn(), callback: vi.fn(), get: vi.fn(), status: vi.fn(), priority: vi.fn() }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(), useState: mocks.state, useEffect: mocks.effect, useRef: mocks.ref, useCallback: mocks.callback }));
vi.mock('../../services/incident.service', async (original) => ({ ...await original<typeof import('../../services/incident.service')>(), fetchIncidentById: mocks.get, changeIncidentStatus: mocks.status, changeIncidentPriority: mocks.priority }));
const reported: IncidentDetail = { ...loadMockAssignment(MOCK_INCIDENT_ID).incident, status: 'reported', priority: 'medium' };
const validated: IncidentDetail = { ...reported, status: 'validated' };
let harness: ReturnType<typeof createHookHarness>;
const render = () => harness.render(() => useIncidentValidation(reported.id, 'jwt-admin'));
beforeEach(() => {
  vi.clearAllMocks(); harness = createHookHarness();
  mocks.state.mockImplementation(harness.useState); mocks.effect.mockImplementation(harness.useEffect);
  mocks.ref.mockImplementation((initial: unknown) => harness.useMemo(() => ({ current: initial }), []));
  mocks.callback.mockImplementation((fn: unknown, deps: DependencyList) => harness.useMemo(() => fn, deps));
});
afterEach(() => harness.unmount());
async function load(detail: IncidentDetail) { mocks.get.mockResolvedValueOnce(detail); render(); await flushPromises(); return render(); }
function selectPriority() {
  render().handleDecisionSelect('validate'); render().setSelectedPriority('high'); render().setJustification('Se requiere una reparacion urgente'); return render();
}
it('recupera prioridad en una validada tras recargar sin repetir el cambio de estado', async () => {
  await load(reported);
  mocks.status.mockResolvedValueOnce(validated); mocks.priority.mockRejectedValueOnce(new Error('respuesta perdida'));
  await selectPriority().handleSubmit();
  expect(render().requiresReload).toBe(true); expect(render().incident?.status).toBe('validated');
  await render().handleSubmit(); expect(mocks.priority).toHaveBeenCalledTimes(1);
  render().reset(); await load(validated);
  mocks.priority.mockResolvedValueOnce({ ...validated, priority: 'high' });
  await selectPriority().handleSubmit();
  expect(mocks.status).toHaveBeenCalledTimes(1); expect(mocks.priority).toHaveBeenCalledTimes(2);
  expect(render().incident?.priority).toBe('high'); expect(render().decision).toBeNull();
});
it('una respuesta de estado tardia no lanza la segunda mutacion tras desmontar', async () => {
  await load(reported); const pending = deferred<IncidentDetail>(); mocks.status.mockReturnValueOnce(pending.promise);
  const request = selectPriority().handleSubmit(); harness.unmount(); pending.resolve(validated); await request;
  expect(mocks.priority).not.toHaveBeenCalled();
});
it('una incidencia validada no permite descartarla ni repetir status', async () => {
  await load(validated); render().handleDecisionSelect('reject'); await render().handleSubmit();
  expect(mocks.status).not.toHaveBeenCalled(); expect(mocks.priority).not.toHaveBeenCalled();
});
