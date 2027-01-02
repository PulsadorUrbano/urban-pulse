import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { IncidentMapPanel } from '../../components/incident-map-panel';
import type { IncidentMapResponse } from '../../types/incident-map';
import { createHookHarness } from '../hooks/hook-harness';

const mocks = vi.hoisted(() => ({ useState: vi.fn(), canvas: vi.fn() }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(), useState: mocks.useState }));
vi.mock('../../hooks/use-incident-map-canvas', () => ({ useIncidentMapCanvas: mocks.canvas }));

const points: IncidentMapResponse = {
  mode: 'points', limit: 500, truncated: false, items: [
    { type: 'point', id: 'incidencia-1', title: 'Farola apagada', status: 'reported', priority: 'high',
      categoryId: 'cat-1', latitude: 36.72, longitude: -4.42, createdAt: '2026-11-30T10:00:00.000Z' },
  ],
};
const clusters: IncidentMapResponse = {
  mode: 'clusters', limit: 500, truncated: false, items: [
    { type: 'cluster', id: 'grid:13:ejemplo', latitude: 36.72, longitude: -4.42, count: 1,
      bbox: [-4.42, 36.72, -4.42, 36.72] },
  ],
};
let harness: ReturnType<typeof createHookHarness>;
const defaults = { data: points, loading: false, error: null, onRetry: vi.fn(), onOpenIncident: vi.fn() };

function render(overrides: Partial<Parameters<typeof IncidentMapPanel>[0]> = {}) {
  return renderToStaticMarkup(harness.render(() => IncidentMapPanel({ ...defaults, ...overrides })));
}

function selectPoint() {
  const select: (id: string) => void = mocks.canvas.mock.calls.at(-1)?.[1];
  select('incidencia-1');
}

beforeEach(() => {
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.canvas.mockReturnValue({ containerRef: { current: null }, focusMarker: vi.fn(), tileError: false, retryTiles: vi.fn() });
});
afterEach(() => harness.unmount());

it('entrega los grupos del servidor al lienzo sin recalcularlos ni abrir una ficha', () => {
  const markup = render({ data: clusters });
  expect(mocks.canvas.mock.calls.at(-1)?.[0]).toBe(clusters.items);
  expect(markup).not.toContain('Incidencia seleccionada');
});

it('actualiza una selección vigente y resuelve su categoría con el catálogo recibido', () => {
  render();
  selectPoint();
  const updated: IncidentMapResponse = {
    ...points, items: [{ ...points.items[0], title: 'Farola reparada', status: 'resolved' as const }],
  };
  const markup = render({
    data: updated, categories: [{ id: 'cat-1', name: 'Alumbrado', createdAt: '2026-11-30' }],
  });
  expect(markup).toContain('Farola reparada');
  expect(markup).toContain('Resuelta');
  expect(markup).toContain('Alumbrado');
});

it.each([{ data: clusters }, { loading: true }, { error: 'Sin conexión' }])(
  'cierra la selección al quedar fuera de la respuesta y no la restaura después: %j', (change) => {
    render();
    selectPoint();
    expect(render()).toContain('Incidencia seleccionada');
    expect(render(change)).not.toContain('Incidencia seleccionada');
    expect(render()).not.toContain('Incidencia seleccionada');
  },
);

it('no representa marcadores antiguos durante la carga o un error', () => {
  render({ loading: true });
  expect(mocks.canvas.mock.calls.at(-1)?.[0]).toEqual([]);
  render({ error: 'Sin conexión' });
  expect(mocks.canvas.mock.calls.at(-1)?.[0]).toEqual([]);
});

it('mantiene separados el fallo de consulta y el fallo cartográfico', () => {
  mocks.canvas.mockReturnValue({ containerRef: { current: null }, focusMarker: vi.fn(), tileError: true, retryTiles: vi.fn() });
  const markup = render({ data: null, error: 'No se pudo consultar la API' });
  expect(markup).toContain('Reintentar mapa base');
  expect(markup).toContain('Reintentar consulta');
  expect(markup).not.toContain('No hay incidencias');
});
