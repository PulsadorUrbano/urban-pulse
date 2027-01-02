import { AlertCircle, AlertTriangle } from 'lucide-react';

import { ALERT_CLASSES, FLOATING_PANEL_CLASS } from '../constants/incident-styles';
import type { IncidentMapResponse } from '../types/incident-map';

interface IncidentMapStatusProps {
  data: IncidentMapResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  tileError: boolean;
  onRetryTiles: () => void;
}

export function IncidentMapStatus({ data, loading, error, onRetry, tileError, onRetryTiles }: IncidentMapStatusProps) {
  const statusBanner = loading ? (
    <p
      role="status"
      className={`${FLOATING_PANEL_CLASS} pointer-events-auto inline-flex items-center gap-2 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-200`}
    >
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-900 dark:bg-zinc-100" aria-hidden="true" />
      <span>Cargando incidencias del mapa…</span>
    </p>
  ) : error ? (
    <div role="alert" className={`${ALERT_CLASSES.red} pointer-events-auto max-w-md py-2 shadow-sm`}>
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{error}</p>
        <button type="button" onClick={onRetry} className="mt-1 font-semibold underline">
          Reintentar consulta
        </button>
      </div>
    </div>
  ) : data?.truncated ? (
    <div role="status" className={`${ALERT_CLASSES.amber} pointer-events-auto max-w-md py-2 shadow-sm`}>
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <p className="font-medium">
        Se muestra parte de los resultados. Acerca el mapa o aplica filtros para ver más incidencias.
      </p>
    </div>
  ) : data?.items.length === 0 ? (
    <p
      role="status"
      className={`${FLOATING_PANEL_CLASS} pointer-events-auto inline-flex items-center px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-zinc-200`}
    >
      No hay incidencias en esta zona con los filtros actuales.
    </p>
  ) : null;

  if (!tileError && !statusBanner) return null;

  return (
    <div className="flex flex-col items-start gap-1.5">
      {tileError && (
        <div role="alert" className={`${ALERT_CLASSES.red} pointer-events-auto max-w-md py-2 shadow-sm`}>
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-medium">No se ha podido cargar el fondo del mapa. Puedes consultar los puntos visibles si hay datos disponibles.</p>
            <button type="button" onClick={onRetryTiles} className="mt-1 font-semibold underline">
              Reintentar mapa base
            </button>
          </div>
        </div>
      )}
      {statusBanner}
    </div>
  );
}
