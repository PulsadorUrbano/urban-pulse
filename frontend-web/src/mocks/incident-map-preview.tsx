import { useState } from 'react';

import { IncidentMapPanel } from '../components/incident-map-panel';
import { useTheme } from '../hooks/use-theme';
import type { IncidentCategory } from '../types/incident';
import type { IncidentMapResponse, IncidentMapViewport } from '../types/incident-map';

const CATEGORY_ID = '00000000-0000-4000-8000-000000000010';
const POINTS: IncidentMapResponse = {
  mode: 'points', limit: 500, truncated: false, items: [
    { type: 'point', id: '00000000-0000-4000-8000-000000000001', title: 'Farola apagada (ejemplo)',
      status: 'reported', priority: 'high', categoryId: CATEGORY_ID, latitude: 36.7213, longitude: -4.4214,
      createdAt: '2026-11-30T10:00:00.000Z' },
    { type: 'point', id: '00000000-0000-4000-8000-000000000002', title: 'Acera deteriorada (ejemplo)',
      status: 'validated', priority: 'medium', categoryId: null, latitude: 36.724, longitude: -4.424,
      createdAt: '2026-11-30T10:00:00.000Z' },
  ],
};
const CLUSTERS: IncidentMapResponse = {
  mode: 'clusters', limit: 500, truncated: false, items: [
    { type: 'cluster', id: 'grid:13:ejemplo', latitude: 36.7226, longitude: -4.4227,
      count: 2, bbox: [-4.424, 36.7213, -4.4214, 36.724] },
  ],
};
const SINGLE_CLUSTER: IncidentMapResponse = {
  mode: 'clusters', limit: 500, truncated: false, items: [
    { type: 'cluster', id: 'grid:13:unico', latitude: 36.7213, longitude: -4.4214,
      count: 1, bbox: [-4.4214, 36.7213, -4.4214, 36.7213] },
  ],
};
const EMPTY: IncidentMapResponse = { mode: 'points', limit: 500, truncated: false, items: [] };
const SINGLE_POINT: IncidentMapResponse = { ...POINTS, items: POINTS.items.slice(0, 1) };
const PARTIAL: IncidentMapResponse = { ...POINTS, truncated: true };
const CATEGORIES: readonly IncidentCategory[] = [
  { id: CATEGORY_ID, name: 'Alumbrado', createdAt: '2026-11-30T10:00:00.000Z' },
];

export function IncidentMapPreview() {
  const { isDarkMode, toggleTheme } = useTheme();
  const [openedId, setOpenedId] = useState<string | null>(null);
  const [scenario, setScenario] = useState('points');
  const [viewport, setViewport] = useState<IncidentMapViewport | null>(null);
  const atPointZoom = (viewport?.zoom ?? 13) >= 16;
  const data = scenario === 'empty' ? EMPTY : scenario === 'partial' ? PARTIAL
    : scenario === 'clusters' && !atPointZoom ? CLUSTERS
    : scenario === 'single' ? (atPointZoom ? SINGLE_POINT : SINGLE_CLUSTER) : POINTS;
  return (
    <main className="min-h-screen bg-zinc-50 p-4 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-black tracking-tight">Mapa de incidencias</h1>
          <button type="button" onClick={toggleTheme} className="rounded-xl border border-zinc-300 px-4 py-2 text-sm dark:border-zinc-700">
            {isDarkMode ? 'Usar tema claro' : 'Usar tema oscuro'}
          </button>
        </div>
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Vista de desarrollo con datos ficticios. Sin conexión a la API de incidencias.
        </p>
        <label className="block text-sm">
          Escenario del mapa
          <select
            aria-label="Escenario del mapa" value={scenario}
            onChange={(event) => { setScenario(event.target.value); setViewport(null); setOpenedId(null); }}
            className="ml-3 rounded-lg border border-zinc-300 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="points">Puntos</option>
            <option value="clusters">Agrupaciones</option>
            <option value="single">Grupo con una incidencia</option>
            <option value="empty">Sin resultados</option>
            <option value="loading">Cargando</option>
            <option value="error">Error de consulta</option>
            <option value="partial">Resultado parcial</option>
            <option value="category">Catálogo no disponible</option>
          </select>
        </label>
        <IncidentMapPanel
          key={scenario} data={data} loading={scenario === 'loading'}
          error={scenario === 'error' ? 'No se pudo cargar el mapa de incidencias.' : null}
          onRetry={() => { setScenario('points'); setViewport(null); }}
          categories={scenario === 'category' ? [] : CATEGORIES}
          onViewportChange={setViewport} onOpenIncident={setOpenedId}
        />
        {openedId && <p role="status" className="text-sm">Selección recibida: {openedId}. Navegación pendiente de integración.</p>}
      </div>
    </main>
  );
}

