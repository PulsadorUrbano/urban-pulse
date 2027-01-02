import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';

import { IncidentListView } from '../../components/incident-list-view';
import type { BackendUser } from '../../types/user';

const useIncidentList = vi.hoisted(() => vi.fn());
const useIncidentCategories = vi.hoisted(() => vi.fn());
const useMapIncidents = vi.hoisted(() => vi.fn());
const mapPanel = vi.hoisted(() => vi.fn());

vi.mock('../../hooks/use-incident-list', () => ({ useIncidentList }));
vi.mock('../../hooks/use-incident-categories', () => ({ useIncidentCategories }));
vi.mock('../../hooks/use-map-incidents', () => ({ useMapIncidents }));
vi.mock('../../components/incident-map-panel', () => ({ IncidentMapPanel: mapPanel }));

const user: BackendUser = {
  id: 'usuario-prueba',
  username: 'operador',
  email: 'operador@example.test',
  role: 'admin',
  source: 'backend',
  phone: null,
};

beforeEach(() => {
  useIncidentList.mockReset();
  useIncidentCategories.mockReset();
  useMapIncidents.mockReset().mockReturnValue({ data: null, loading: false, error: null, retry: vi.fn() });
  mapPanel.mockReset().mockReturnValue(null);
  useIncidentCategories.mockReturnValue({
    items: [{ id: 'cat-1', name: 'Iluminación', createdAt: '2026-11-25T10:00:00Z' }],
    loading: false, error: null, retry: vi.fn(),
  });
  useIncidentList.mockReturnValue({
    items: [{ id: 'incidencia-prueba', title: 'Farola apagada', status: 'reported', createdAt: '2026-11-20T10:00:00Z' }],
    hasMore: true,
    loading: false,
    error: null,
  });
});

function renderList(role: BackendUser['role']): string {
  return renderToStaticMarkup(
    <IncidentListView
      user={{ ...user, role }}
      token="token-prueba"
      isDarkMode={false}
      onToggleTheme={vi.fn()}
      onLogout={vi.fn()}
      onOpenIncident={vi.fn()}
    />,
  );
}

it.each(['admin', 'administrative'] as const)('carga el listado con el token para el rol %s', (role) => {
  const list = renderList(role);

  expect(useIncidentList).toHaveBeenCalledExactlyOnceWith('token-prueba', {
    priority: undefined, categoryId: undefined,
  });
  expect(useIncidentCategories).toHaveBeenCalledExactlyOnceWith(true);
  expect(list).toContain('Farola apagada');
  expect(useMapIncidents).toHaveBeenCalledWith(expect.objectContaining({ role }), 'token-prueba', null, {});
  expect(mapPanel).toHaveBeenCalled();
});

it.each(['department', 'team', 'technician'] as const)(
  'carga el listado operativo sin depender del zoom para %s',
  (role) => {
    const list = renderList(role);
    expect(useIncidentList).toHaveBeenCalledExactlyOnceWith('token-prueba', {
      priority: undefined, categoryId: undefined,
    }, true);
    expect(list).toContain('Listado de trabajo');
    expect(list).toContain('Farola apagada');
    expect(useMapIncidents).toHaveBeenCalledWith(expect.objectContaining({ role }), 'token-prueba', null, {});
    expect(mapPanel.mock.calls.at(-1)?.[0].onOpenIncident).toEqual(expect.any(Function));
  },
);

it('conserva el mapa sin listado operativo para el analista', () => {
  const list = renderList('analyst');
  expect(useIncidentList).toHaveBeenCalledExactlyOnceWith(null, { priority: undefined, categoryId: undefined });
  expect(list).not.toContain('Farola apagada');
  expect(mapPanel.mock.calls.at(-1)?.[0].onOpenIncident).toBeUndefined();
});

it('muestra los selectores de prioridad y categoría con las opciones del catálogo', () => {
  const list = renderList('admin');
  expect(list).toContain('Todas las prioridades');
  expect(list).toContain('Todas las categorías');
  expect(list).toContain('Iluminación');
  expect(list).toContain('value="cat-1"');
  expect(list).not.toContain('Cargar más» para completar');
});

it('el fallo del catálogo mantiene el listado y ofrece un reintento independiente', () => {
  useIncidentCategories.mockReturnValue({ items: [], loading: false, error: 'Sin catálogo', retry: vi.fn() });
  const list = renderList('admin');
  expect(list).toContain('Sin catálogo');
  expect(list).toContain('Reintentar categorías');
  expect(list).toContain('Farola apagada');
  expect(list).toContain('Todas las prioridades');
  expect(list).toContain('Cargar más');
});

it('muestra la carga de categorías sin bloquear la lista de incidencias', () => {
  useIncidentCategories.mockReturnValue({ items: [], loading: true, error: null, retry: vi.fn() });
  const list = renderList('admin');
  expect(list).toContain('Cargando categorías');
  expect(list).toContain('aria-busy="true"');
  expect(list).toContain('Farola apagada');
});

it('mantiene listado y paginación aunque la consulta del mapa falle', () => {
  useMapIncidents.mockReturnValue({ data: null, loading: false, error: 'Mapa no disponible', retry: vi.fn() });
  const list = renderList('admin');
  expect(list).toContain('Farola apagada');
  expect(list).toContain('Cargar más');
  expect(mapPanel.mock.calls.at(-1)?.[0]).toMatchObject({ error: 'Mapa no disponible' });
});

it('un fallo del listado no impide representar el resultado del mapa', () => {
  const data = { mode: 'clusters', items: [], limit: 500, truncated: false };
  useIncidentList.mockReturnValue({ items: [], loading: false, error: 'Listado no disponible', hasMore: false });
  useMapIncidents.mockReturnValue({ data, loading: false, error: null, retry: vi.fn() });
  expect(renderList('admin')).toContain('Listado no disponible');
  expect(mapPanel.mock.calls.at(-1)?.[0]).toMatchObject({ data, error: null });
});
