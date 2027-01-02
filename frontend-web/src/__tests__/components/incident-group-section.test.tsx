import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';

import { IncidentGroupSection } from '../../components/incident-group-section';

const mocks = vi.hoisted(() => ({ pages: vi.fn() }));
vi.mock('../../hooks/use-cursor-pages', () => ({ useCursorPages: mocks.pages }));

const child = {
  id: 'b', title: 'Luz rota', status: 'reported', priority: 'low', createdAt: '2027-01-01T10:00:00Z', version: 1,
  urbanContext: { weather: 'Lluvia', traffic: null, mobility: 'Centro', environment: null, demography: 12000 },
};
const pages = { items: [child], hasMore: false, loading: false, error: null, accessStatus: null, loadMore: vi.fn(), retry: vi.fn(), reload: vi.fn() };

function render(canSplit: boolean) {
  return renderToStaticMarkup(
    <IncidentGroupSection principalId="a" token="jwt" canSplit={canSplit} disabled={false} onOpenIncident={vi.fn()} onSplit={vi.fn()} onLogout={vi.fn()} />,
  );
}
beforeEach(() => { mocks.pages.mockReturnValue(pages); });

it('muestra cada hija con su contexto guardado y omite los datos ausentes', () => {
  const section = render(true);
  expect(section).toContain('Luz rota');
  expect(section).toContain('Meteorología (AEMET)');
  expect(section).toContain('Lluvia');
  expect(section).not.toContain('Tráfico');
});

it('solo ofrece separar a quien puede hacerlo', () => {
  expect(render(true)).toContain('aria-label="Separar «Luz rota»"');
  const readOnly = render(false);
  expect(readOnly).not.toContain('Separar');
  expect(readOnly).toContain('aria-label="Abrir «Luz rota»"');
});

it('permite reintentar si no se pueden cargar las hijas', () => {
  mocks.pages.mockReturnValue({ ...pages, items: [], error: 'Sin conexión' });
  expect(render(true)).toContain('Reintentar');
});
