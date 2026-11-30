import { useState } from 'react';

import { IncidentMapPanel, type IncidentMapItem } from '../components/incident-map-panel';
import { useTheme } from '../hooks/use-theme';

const EXAMPLE_INCIDENTS: readonly IncidentMapItem[] = [
  { id: 'ejemplo-farola', title: 'Farola apagada (ejemplo)', status: 'reported', priority: 'high',
    category: 'Alumbrado', latitude: 36.7213, longitude: -4.4214 },
  { id: 'ejemplo-acera', title: 'Acera deteriorada (ejemplo)', status: 'validated', priority: 'medium',
    category: 'Vía pública', latitude: 36.728, longitude: -4.4305 },
];

export function IncidentMapPreview() {
  const { isDarkMode, toggleTheme } = useTheme();
  const [openedId, setOpenedId] = useState<string | null>(null);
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
        <IncidentMapPanel incidents={EXAMPLE_INCIDENTS} onOpenIncident={setOpenedId} />
        {openedId && <p role="status" className="text-sm">Selección recibida: {openedId}. Navegación pendiente de integración.</p>}
      </div>
    </main>
  );
}

