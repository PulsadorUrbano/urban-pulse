import { LocateFixed } from 'lucide-react';
import { useState } from 'react';

import { resolveMapTiles, type MapBaseStyle } from '../constants/map';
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

const MAP_STYLE_OPTIONS: readonly { value: MapBaseStyle; label: string }[] = [
  { value: 'clean', label: 'Mapa' },
  { value: 'streets', label: 'Callejero' },
  { value: 'satellite', label: 'Satélite' },
];

interface IncidentMapPanelProps {
  data: IncidentMapResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onOpenIncident?: (id: string) => void;
  categories?: readonly IncidentCategory[];
  onViewportChange?: (viewport: IncidentMapViewport, view: IncidentMapViewState) => void;
  initialView?: IncidentMapViewState;
  isDarkMode?: boolean;
  highlightedId?: string | null;
  onHoverIncident?: (id: string | null) => void;
}

function summarizeMapItems(data: IncidentMapResponse | null): string | null {
  if (!data || data.items.length === 0) return null;
  if (data.mode === 'clusters') {
    const total = data.items.reduce((acc, item) => acc + (item.type === 'cluster' ? item.count : 1), 0);
    return total.toLocaleString('es-ES');
  }
  return data.items.length.toLocaleString('es-ES');
}

export function IncidentMapPanel({
  data,
  loading,
  error,
  onRetry,
  onOpenIncident,
  categories = NO_CATEGORIES,
  onViewportChange,
  initialView,
  isDarkMode = false,
  highlightedId = null,
  onHoverIncident,
}: IncidentMapPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mapStyle, setMapStyle] = useState<MapBaseStyle>('clean');
  const visibleData = loading || error ? null : data;
  const selected = visibleData?.mode === 'points'
    ? visibleData.items.find(({ id }) => id === selectedId) : undefined;
  // La selección no debe reaparecer cuando vuelva una respuesta antigua o cambie el modo.
  if (selectedId !== null && !selected) setSelectedId(null);

  const canvas = useIncidentMapCanvas(
    visibleData?.items ?? NO_MAP_ITEMS,
    setSelectedId,
    onViewportChange,
    initialView,
    selectedId,
    isDarkMode,
    highlightedId,
    onHoverIncident,
    mapStyle,
  );
  const { containerRef, focusMarker, tileError, retryTiles, resetView } = canvas;

  const handleClose = () => {
    if (selectedId) focusMarker(selectedId);
    setSelectedId(null);
  };

  const summary = summarizeMapItems(visibleData);
  const tileConfig = resolveMapTiles(isDarkMode, mapStyle);
  const tileFilterClasses = [
    tileConfig.applyDarkFilter ? 'up-map-dark-filter' : '',
    tileConfig.applyLightMute ? 'up-map-light-mute' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className="relative lg:h-full">
      <div className={`${tileFilterClasses} up-surface-l1 relative h-80 w-full overflow-hidden rounded-lg border border-zinc-200/90 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 sm:h-[26rem] lg:h-full`}>
        {loading && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden"
          >
            <div className="up-map-progress h-full w-1/3 bg-zinc-900 dark:bg-zinc-100" />
          </div>
        )}
        <div className="pointer-events-none absolute left-14 right-3 top-12 z-20 sm:right-52 sm:top-3">
          <IncidentMapStatus
            data={data}
            loading={loading}
            error={error}
            onRetry={onRetry}
            tileError={tileError}
            onRetryTiles={retryTiles}
          />
        </div>
        <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
          <div
            role="group"
            aria-label="Estilo del mapa"
            className="up-surface-l2 inline-flex items-center rounded-md border border-zinc-200/90 bg-white/95 p-0.5 dark:border-zinc-700/80 dark:bg-zinc-900/95"
          >
            {MAP_STYLE_OPTIONS.map((option) => {
              const active = mapStyle === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMapStyle(option.value)}
                  className={`up-pressable h-6 rounded px-2 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => resetView?.()}
            aria-label="Centrar en Málaga"
            title="Centrar en Málaga"
            className="up-pressable up-surface-l2 inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200/90 bg-white/95 text-zinc-600 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-zinc-900 dark:border-zinc-700/80 dark:bg-zinc-900/95 dark:text-zinc-300 dark:hover:text-zinc-100 dark:focus-visible:outline-zinc-100"
          >
            <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div
          ref={containerRef}
          role="region"
          aria-label="Mapa de incidencias"
          aria-busy={loading}
          className="relative isolate z-0 h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100"
        />
        <div
          aria-label="Leyenda del mapa"
          className="pointer-events-none absolute bottom-7 left-2.5 z-10 hidden max-w-[calc(100%-1.25rem)] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border border-zinc-200/90 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950/95 dark:text-zinc-300 sm:flex"
        >
          {summary && (
            <>
              <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{summary}</span>
              <span className="h-3 w-px bg-zinc-300 dark:bg-zinc-700" aria-hidden="true" />
            </>
          )}
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-red-700 dark:bg-red-500" aria-hidden="true" />
            Alta
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-500" aria-hidden="true" />
            Media
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-zinc-700 dark:bg-zinc-300" aria-hidden="true" />
            Baja
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-700 dark:bg-emerald-500" aria-hidden="true" />
            Resuelta
          </span>
        </div>
      </div>
      {selected && (
        <div className="mt-2 sm:absolute sm:bottom-7 sm:right-3 sm:z-20 sm:mt-0 sm:w-[330px] sm:max-w-[calc(100%-1.5rem)]">
          <IncidentMapCard
            incident={{ ...selected, category: resolveMapCategory(selected.categoryId, categories) }}
            onClose={handleClose}
            onOpenIncident={onOpenIncident}
          />
        </div>
      )}
    </div>
  );
}
