import { useState } from 'react';

import { useIncidentMapCanvas } from '../hooks/use-incident-map-canvas';
import type { IncidentCategory } from '../types/incident';
import type {
  IncidentMapCluster, IncidentMapPoint, IncidentMapResponse, IncidentMapViewport, IncidentMapViewState,
} from '../types/incident-map';
import { resolveMapCategory } from '../utils/incident-map';
import { IncidentMapCard } from './incident-map-card';
import { IncidentMapStatus } from './incident-map-status';

const NO_MAP_ITEMS: readonly (IncidentMapPoint | IncidentMapCluster)[] = [];
const NO_CATEGORIES: readonly IncidentCategory[] = [];

interface IncidentMapPanelProps {
  data: IncidentMapResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenIncident: (id: string) => void;
  categories?: readonly IncidentCategory[];
  onViewportChange?: (viewport: IncidentMapViewport, view: IncidentMapViewState) => void;
  initialView?: IncidentMapViewState;
}

export function IncidentMapPanel({
  data, loading, error, onRetry, onOpenIncident, categories = NO_CATEGORIES, onViewportChange, initialView,
}: IncidentMapPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const visibleData = loading || error ? null : data;
  const selected = visibleData?.mode === 'points'
    ? visibleData.items.find(({ id }) => id === selectedId) : undefined;
  // La selección no debe reaparecer cuando vuelva una respuesta antigua o cambie el modo.
  if (selectedId !== null && !selected) setSelectedId(null);
  const { containerRef, focusMarker, tileError, retryTiles } = useIncidentMapCanvas(
    visibleData?.items ?? NO_MAP_ITEMS, setSelectedId, onViewportChange, initialView,
  );

  const handleClose = () => {
    if (selectedId) focusMarker(selectedId);
    setSelectedId(null);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Selecciona un marcador para consultar su ficha o un grupo para acercar el mapa.
        Puedes mover el mapa con las flechas y usar + o - para el zoom.
      </p>
      <IncidentMapStatus
        data={data} loading={loading} error={error} onRetry={onRetry}
        tileError={tileError} onRetryTiles={retryTiles}
      />
      <div
        ref={containerRef}
        role="region"
        aria-label="Mapa de incidencias"
        aria-busy={loading}
        className="relative isolate z-0 h-80 w-full rounded-xl border border-zinc-200 bg-zinc-100 focus-visible:outline focus-visible:outline-2 dark:border-zinc-800 dark:bg-zinc-900 sm:h-[28rem]"
      />
      {selected && (
        <IncidentMapCard
          incident={{ ...selected, category: resolveMapCategory(selected.categoryId, categories) }}
          onClose={handleClose} onOpenIncident={onOpenIncident}
        />
      )}
    </div>
  );
}
