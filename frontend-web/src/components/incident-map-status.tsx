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
  return (
    <div className="space-y-3 text-sm">
      {tileError && (
        <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-800 dark:bg-red-950/40 dark:text-red-300">
          <p>No se ha podido cargar el fondo del mapa. Puedes seguir usando el listado.</p>
          <button type="button" onClick={onRetryTiles} className="mt-2 font-semibold underline">Reintentar mapa base</button>
        </div>
      )}
      {loading ? (
        <p role="status" className="text-zinc-600 dark:text-zinc-400">Cargando incidencias del mapa.</p>
      ) : error ? (
        <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-800 dark:bg-red-950/40 dark:text-red-300">
          <p>{error}</p>
          <button type="button" onClick={onRetry} className="mt-2 font-semibold underline">Reintentar consulta</button>
        </div>
      ) : data?.truncated ? (
        <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          Se muestra parte de los resultados. Acerca el mapa o aplica filtros para ver más incidencias.
        </p>
      ) : data?.items.length === 0 ? (
        <p role="status" className="text-zinc-600 dark:text-zinc-400">No hay incidencias en esta zona con los filtros actuales.</p>
      ) : null}
    </div>
  );
}
