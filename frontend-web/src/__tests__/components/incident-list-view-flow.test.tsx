import type { DependencyList } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { IncidentListView } from '../../components/incident-list-view';
import type { useIncidentFilters } from '../../hooks/use-incident-filters';
import type { BackendUser } from '../../types/user';
import { createHookHarness } from '../hooks/hook-harness';

const mocks = vi.hoisted(() => ({
  useState: vi.fn(), useEffect: vi.fn(), useCallback: vi.fn(), list: vi.fn(), map: vi.fn(), panel: vi.fn(), filters: vi.fn(),
  reload: vi.fn(), loadMore: vi.fn(),
}));
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(), useState: mocks.useState, useEffect: mocks.useEffect, useCallback: mocks.useCallback,
}));
vi.mock('../../hooks/use-incident-list', () => ({ useIncidentList: mocks.list }));
vi.mock('../../hooks/use-map-incidents', () => ({ useMapIncidents: mocks.map }));
vi.mock('../../hooks/use-incident-categories', () => ({
  useIncidentCategories: () => ({ items: [], loading: false, error: null, retry: vi.fn() }),
}));
vi.mock('../../components/incident-map-panel', () => ({ IncidentMapPanel: mocks.panel }));
vi.mock('../../components/incident-filters', () => ({ IncidentFilters: mocks.filters }));
vi.mock('../../components/app-header', () => ({ AppHeader: () => null }));
vi.mock('../../components/logout-modal', () => ({ LogoutModal: () => null }));

const user: BackendUser = {
  id: 'operador', role: 'admin', source: 'backend', username: 'operador', email: 'operador@example.test', phone: null,
};
const props = {
  user, token: 'token', isDarkMode: false, onToggleTheme: vi.fn(), onLogout: vi.fn(), onOpenIncident: vi.fn(),
};
let harness: ReturnType<typeof createHookHarness>;

function render(active = true) {
  return renderToStaticMarkup(harness.render(() => IncidentListView({ ...props, active })));
}
function controls(): ReturnType<typeof useIncidentFilters> {
  return mocks.filters.mock.calls.at(-1)?.[0].controls;
}

beforeEach(() => {
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useCallback.mockImplementation((callback: unknown, dependencies: DependencyList) => (
    harness.useMemo(() => callback, dependencies)
  ));
  mocks.panel.mockReturnValue(null);
  mocks.filters.mockReturnValue(null);
  mocks.list.mockReturnValue({
    items: [{ id: 'incidencia-1', title: 'Farola apagada', status: 'reported', createdAt: '2026-11-30' }],
    hasMore: true, loading: false, error: null, reload: mocks.reload, loadMore: mocks.loadMore, retry: vi.fn(),
  });
  mocks.map.mockReturnValue({ data: null, loading: false, error: null, retry: vi.fn() });
});
afterEach(() => harness.unmount());

it('usa un único estado de filtros para el listado y la consulta geográfica', () => {
  render();
  controls().setStatus('validated');
  controls().setPriority('high');
  controls().setCategory('cat-1');
  controls().setFrom('2026-11-01');
  controls().setTo('2026-11-30');
  render();
  const filters = { status: 'validated', priority: 'high', categoryId: 'cat-1', from: '2026-11-01', to: '2026-11-30' };
  expect(mocks.list).toHaveBeenLastCalledWith('token', filters);
  expect(mocks.map).toHaveBeenLastCalledWith(user, 'token', null, filters);
});

it('mover el mapa solo cambia su ventana y conserva los criterios y la paginación del listado', () => {
  render();
  const viewport = { bbox: [-4.5, 36.6, -4.3, 36.8], zoom: 16 };
  const view = { center: [36.72, -4.42], zoom: 16 };
  mocks.panel.mock.calls.at(-1)?.[0].onViewportChange(viewport, view);
  render();
  expect(mocks.map).toHaveBeenLastCalledWith(user, 'token', viewport, {});
  expect(mocks.list).toHaveBeenLastCalledWith('token', {});
  expect(mocks.reload).not.toHaveBeenCalled();
  controls().loadMore();
  expect(mocks.loadMore).toHaveBeenCalledTimes(1);
});

it('suspende consultas durante el detalle y restaura filtros y vista al volver', () => {
  render();
  controls().setPriority('high');
  const viewport = { bbox: [-4.5, 36.6, -4.3, 36.8], zoom: 17 };
  const view = { center: [36.72, -4.42], zoom: 17 };
  mocks.panel.mock.calls.at(-1)?.[0].onViewportChange(viewport, view);
  const hidden = render(false);
  expect(hidden).toContain('hidden=""');
  expect(mocks.list).toHaveBeenLastCalledWith(null, { priority: 'high' });
  expect(mocks.map).toHaveBeenLastCalledWith(user, null, viewport, { priority: 'high' });
  render(true);
  expect(mocks.list).toHaveBeenLastCalledWith('token', { priority: 'high' });
  expect(mocks.map).toHaveBeenLastCalledWith(user, 'token', viewport, { priority: 'high' });
  expect(mocks.panel.mock.calls.at(-1)?.[0].initialView).toEqual(view);
});

it('limpiar filtros restaura ambos conjuntos sin reiniciar la posición del mapa', () => {
  render();
  controls().setPriority('medium');
  controls().setCategory('cat-1');
  const viewport = { bbox: [-4.5, 36.6, -4.3, 36.8], zoom: 16 };
  mocks.panel.mock.calls.at(-1)?.[0].onViewportChange(viewport, { center: [36.72, -4.42], zoom: 16 });
  render();
  controls().reset();
  render();
  expect(mocks.list).toHaveBeenLastCalledWith('token', {});
  expect(mocks.map).toHaveBeenLastCalledWith(user, 'token', viewport, {});
  expect(mocks.reload).toHaveBeenCalledTimes(1);
});

it('comparte el callback de detalle entre mapa y listado y no incluye escenarios ficticios', () => {
  const markup = render();
  expect(mocks.panel.mock.calls.at(-1)?.[0].onOpenIncident).toBe(props.onOpenIncident);
  expect(markup).not.toContain('Escenario del mapa');
  expect(markup).not.toContain('Farola apagada (ejemplo)');
});
