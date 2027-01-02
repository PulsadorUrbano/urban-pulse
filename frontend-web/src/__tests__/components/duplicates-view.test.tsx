import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';

import { DuplicatesView } from '../../components/duplicates-view';
import type { SessionUser } from '../../types/user';

const mocks = vi.hoisted(() => ({ pages: vi.fn() }));
vi.mock('../../hooks/use-cursor-pages', () => ({ useCursorPages: mocks.pages }));

const user: SessionUser = { id: 'u', username: 'admin', email: 'admin@example.test', role: 'admin', source: 'backend', phone: null };
const pages = { items: [], hasMore: false, loading: false, error: null, accessStatus: null, loadMore: vi.fn(), retry: vi.fn(), reload: vi.fn() };
const incident = { id: 'a', title: 'Farola apagada', status: 'reported', priority: 'low', createdAt: '2027-01-01T10:00:00Z' };

function render() {
  return renderToStaticMarkup(
    <DuplicatesView user={user} token="jwt" isDarkMode={false} onToggleTheme={vi.fn()} onLogout={vi.fn()} onBack={vi.fn()} onOpenIncident={vi.fn()} />,
  );
}
beforeEach(() => { mocks.pages.mockReturnValue(pages); });

it('avisa de que no hay candidatas solo cuando la consulta terminó bien', () => {
  expect(render()).toContain('No hay posibles duplicadas por revisar.');
  mocks.pages.mockReturnValue({ ...pages, loading: true });
  expect(render()).not.toContain('No hay posibles duplicadas');
  mocks.pages.mockReturnValue({ ...pages, error: 'Sin conexión' });
  const failed = render();
  expect(failed).not.toContain('No hay posibles duplicadas');
  expect(failed).toContain('role="alert"');
  expect(failed).toContain('Reintentar');
});

it('muestra las razones y un botón con nombre propio para cada pareja', () => {
  mocks.pages.mockReturnValue({ ...pages, items: [{
    principal: incident, child: { ...incident, id: 'b', title: 'Luz rota' },
    reasons: { sameUrbanAsset: true, sameCategory: false, distanceMeters: 3.6, hoursApart: 72, textSimilarity: 0.42 },
  }] });
  const view = render();
  for (const reason of ['Mismo elemento urbano', 'A 4 m', '3 días de diferencia', 'Categoría distinta', 'Texto parecido al 42 %']) {
    expect(view).toContain(reason);
  }
  expect(view).toContain('aria-label="Comparar y unir «Farola apagada» y «Luz rota»"');
});
