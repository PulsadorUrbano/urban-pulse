import { Children, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import App from '../../App';
import { IncidentListView } from '../../components/incident-list-view';
import { IncidentValidationView } from '../../components/incident-validation-view';
import type { BackendUser } from '../../types/user';
import { createHookHarness } from '../hooks/hook-harness';

const mocks = vi.hoisted(() => ({ useState: vi.fn(), useEffect: vi.fn(), auth: vi.fn(), list: vi.fn(), detail: vi.fn(), login: vi.fn(), audit: vi.fn(), duplicates: vi.fn() }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(), useState: mocks.useState, useEffect: mocks.useEffect }));
vi.mock('../../components/dashboard-auditoria', () => ({ DashboardAuditoria: mocks.audit }));
vi.mock('../../components/lazy-views', () => ({ IncidentListView: mocks.list, DashboardAuditoria: mocks.audit, DuplicatesView: mocks.duplicates }));
vi.mock('../../components/app-header', () => ({ AppHeader: () => null }));
vi.mock('../../hooks/use-auth', () => ({ useAuth: mocks.auth }));
vi.mock('../../hooks/use-theme', () => ({ useTheme: () => ({ isDarkMode: false, toggleTheme: vi.fn() }) }));
vi.mock('../../components/incident-list-view', () => ({ IncidentListView: mocks.list }));
vi.mock('../../components/incident-validation-view', () => ({ IncidentValidationView: mocks.detail }));
vi.mock('../../components/login-view', () => ({ LoginView: mocks.login }));
vi.mock('../../components/incident-assignment-demo', () => ({ IncidentAssignmentDemo: () => null }));

const user: BackendUser = {
  id: 'operador', role: 'admin', source: 'backend', username: 'operador', email: 'operador@example.test', phone: null,
};
let harness: ReturnType<typeof createHookHarness>;

function render() {
  const tree = harness.render(() => App());
  renderToStaticMarkup(tree);
  return tree;
}

function findBack(node: ReactNode): (() => void) | undefined {
  if (!isValidElement<{ children?: ReactNode; onClick?: () => void; onBack?: () => void }>(node)) return;
  if (node.type === 'button' && node.props.children === 'Volver al listado') return node.props.onClick;
  if (node.type === IncidentValidationView && node.props.onBack) return node.props.onBack;
  for (const child of Children.toArray(node.props.children)) {
    const callback = findBack(child);
    if (callback) return callback;
  }
}

function findPanelKey(node: ReactNode): string | null | undefined {
  if (!isValidElement<{ children?: ReactNode }>(node)) return;
  if (node.type === IncidentListView) return node.key;
  for (const child of Children.toArray(node.props.children)) {
    const key = findPanelKey(child);
    if (key !== undefined) return key;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.list.mockReturnValue(null);
  mocks.detail.mockReturnValue(null);
  mocks.login.mockReturnValue(null);
  mocks.duplicates.mockReturnValue(null);
  mocks.auth.mockReturnValue({ user, token: { accessToken: 'token' }, isRestoringSession: false, logout: vi.fn() });
  const location = { search: '', pathname: '/', hash: '' };
  const navigate = (_state: unknown, _title: string, url: string) => { location.search = new URL(url, 'http://localhost').search; };
  vi.stubGlobal('window', { location, history: { pushState: vi.fn(navigate), replaceState: vi.fn(navigate) }, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { harness.unmount(); vi.unstubAllGlobals(); });

it('abre y cierra el detalle manteniendo la misma instancia del panel', () => {
  const initial = render();
  expect(mocks.list.mock.calls.at(-1)?.[0].active).toBe(true);
  mocks.list.mock.calls.at(-1)?.[0].onOpenIncident('incidencia-1');
  expect(window.location.search).toBe('?incidencia=incidencia-1');
  const detail = render();
  expect(mocks.list.mock.calls.at(-1)?.[0].active).toBe(false);
  expect(mocks.detail.mock.calls.at(-1)?.[0]).toMatchObject({ incidentId: 'incidencia-1', token: 'token' });
  expect(findPanelKey(detail)).toBe(findPanelKey(initial));
  const back = findBack(detail);
  expect(back).toBeTypeOf('function');
  back?.();
  expect(window.location.search).toBe('');
  const returned = render();
  expect(mocks.list.mock.calls.at(-1)?.[0].active).toBe(true);
  expect(findPanelKey(returned)).toBe(findPanelKey(initial));
});

it('una URL de detalle inicia el panel inactivo sin perder el enlace directo', () => {
  Object.assign(window.location, { search: '?incidencia=incidencia-directa' });
  render();
  expect(mocks.list.mock.calls.at(-1)?.[0].active).toBe(false);
  expect(mocks.detail.mock.calls.at(-1)?.[0].incidentId).toBe('incidencia-directa');
});

it('auditor entra sin montar ni consultar pantallas de incidencias', () => {
  mocks.auth.mockReturnValue({ user: { ...user, role: 'auditor' }, token: { accessToken: 'jwt' } });
  render();
  expect(mocks.audit).toHaveBeenCalled();
  expect(mocks.list).not.toHaveBeenCalled();
  expect(mocks.detail).not.toHaveBeenCalled();
});

it.each(['analyst', 'administrative', 'department', 'team', 'technician', 'civic'])(
'deniega enlace directo al rol %s antes de montar auditoría', (role) => {
  mocks.auth.mockReturnValue({ user: { ...user, role }, token: { accessToken: 'jwt' } });
  Object.assign(window.location, { search: '?vista=auditoria&incidencia=otra' });
  render();
  expect(mocks.audit).not.toHaveBeenCalled();
  expect(mocks.list).not.toHaveBeenCalled();
  expect(mocks.detail).not.toHaveBeenCalled();
});

it('admin admite enlace directo; una sesión mock no lo admite', () => {
  Object.assign(window.location, { search: '?vista=auditoria' });
  render();
  expect(mocks.audit).toHaveBeenCalled();
  mocks.audit.mockClear();
  mocks.auth.mockReturnValue({ user: { ...user, source: 'mock' }, token: { accessToken: 'mock' } });
  render();
  expect(mocks.audit).not.toHaveBeenCalled();
});

it('cerrar sesión limpia la URL de auditoría para la siguiente identidad', () => {
  Object.assign(window.location, { search: '?vista=auditoria' });
  render(); mocks.audit.mock.calls.at(-1)?.[0].onLogout();
  mocks.auth.mockReturnValue({ user: null, token: null }); render();
  mocks.auth.mockReturnValue({ user: { ...user, role: 'analyst' }, token: { accessToken: 'otro-jwt' } });
  mocks.audit.mockClear(); render();
  expect(mocks.audit).not.toHaveBeenCalled(); expect(mocks.list).toHaveBeenCalled();
  expect(window.location.search).toBe('');
});

it('cambiar de cuenta cambia la identidad del panel para reiniciar su contexto', () => {
  const previous = findPanelKey(render());
  mocks.auth.mockReturnValue({ user: { ...user, id: 'otro-operador' }, token: { accessToken: 'otro-token' } });
  expect(findPanelKey(render())).not.toBe(previous);
});

it('cerrar sesión sale del detalle y retira el panel de la navegación', () => {
  render();
  mocks.list.mock.calls.at(-1)?.[0].onOpenIncident('incidencia-1');
  render();
  mocks.detail.mock.calls.at(-1)?.[0].onLogout();
  expect(mocks.auth.mock.results.at(-1)?.value.logout).toHaveBeenCalledTimes(1);
  mocks.auth.mockReturnValue({ user: null, token: null, isRestoringSession: false });
  mocks.list.mockClear();
  mocks.detail.mockClear();
  render();
  expect(mocks.login).toHaveBeenCalled();
  expect(mocks.list).not.toHaveBeenCalled();
  expect(mocks.detail).not.toHaveBeenCalled();
});

it('popstate restaura el expediente y vuelve al listado sin cambiar su instancia', () => {
  const initial = findPanelKey(render());
  const callback = vi.mocked(window.addEventListener).mock.calls.find(([event]) => event === 'popstate')?.[1];
  expect(callback).toBeTypeOf('function');
  Object.assign(window.location, { search: '?incidencia=historial' });
  if (typeof callback === 'function') callback(new Event('popstate'));
  expect(findPanelKey(render())).toBe(initial);
  expect(mocks.detail.mock.calls.at(-1)?.[0].incidentId).toBe('historial');
  Object.assign(window.location, { search: '' });
  if (typeof callback === 'function') callback(new Event('popstate'));
  render(); expect(mocks.list.mock.calls.at(-1)?.[0].active).toBe(true);
});
it('no monta ninguna vista privada si la revalidacion de una sesion real no pudo completarse', () => {
  mocks.auth.mockReturnValue({ user, token: { accessToken: 'jwt' }, restoreBlocked: true, retryRestore: vi.fn() });
  const html = renderToStaticMarkup(harness.render(() => App()));
  expect(html).toContain('No se pudo comprobar');
  expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.detail).not.toHaveBeenCalled(); expect(mocks.audit).not.toHaveBeenCalled();
});

it.each(['admin', 'administrative'])('el rol %s abre las duplicadas y pasa de ellas al detalle', (role) => {
  mocks.auth.mockReturnValue({ user: { ...user, role }, token: { accessToken: 'jwt' } });
  render();
  mocks.list.mock.calls.at(-1)?.[0].onOpenDuplicates();
  expect(window.location.search).toBe('?vista=duplicadas');
  render();
  mocks.duplicates.mock.calls.at(-1)?.[0].onOpenIncident('principal');
  expect(window.location.search).toBe('?incidencia=principal');
  render();
  expect(mocks.detail.mock.calls.at(-1)?.[0].incidentId).toBe('principal');
});

it.each(['analyst', 'department', 'team', 'technician'])('el rol %s no accede a las duplicadas ni por enlace directo', (role) => {
  mocks.auth.mockReturnValue({ user: { ...user, role }, token: { accessToken: 'jwt' } });
  Object.assign(window.location, { search: '?vista=duplicadas' });
  render();
  expect(mocks.duplicates).not.toHaveBeenCalled();
  expect(mocks.list.mock.calls.at(-1)?.[0].onOpenDuplicates).toBeUndefined();
});
