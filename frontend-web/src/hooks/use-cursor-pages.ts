import { useEffect, useState } from 'react';

import { IncidentAccessError } from '../services/incident.service';
import type { CursorPage } from '../types/incident-group';

type LoadPage<T> = (cursor: string | undefined, signal: AbortSignal) => Promise<CursorPage<T>>;

interface PageRequest<T> {
  load: LoadPage<T> | null;
  cursor?: string;
}

interface PagesResult<T> {
  request: PageRequest<T>;
  items: T[];
  nextCursor: string | null;
  error: string | null;
  accessStatus: 401 | 403 | null;
}

// Listado con cursor. `load` debe estar memorizado: al cambiar, se empieza desde la primera página.
export function useCursorPages<T>(load: LoadPage<T> | null, keyOf: (item: T) => string) {
  const [requested, setRequested] = useState<PageRequest<T>>({ load });
  const [result, setResult] = useState<PagesResult<T> | null>(null);
  if (requested.load !== load) setRequested({ load });

  useEffect(() => {
    if (!requested.load) return;
    const controller = new AbortController();
    requested.load(requested.cursor, controller.signal)
      .then(({ items, nextCursor }) => {
        if (controller.signal.aborted) return;
        setResult((previous) => {
          const loaded = requested.cursor && previous?.request.load === requested.load ? previous.items : [];
          // Si los datos cambian entre páginas, una fila puede llegar repetida.
          const known = new Set(loaded.map(keyOf));
          return {
            request: requested,
            items: [...loaded, ...items.filter((item) => !known.has(keyOf(item)))],
            nextCursor,
            error: null,
            accessStatus: null,
          };
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setResult((previous) => {
          const accessStatus = error instanceof IncidentAccessError ? error.status : null;
          // Sin acceso no se conserva nada de lo que ya se había cargado.
          const keep = !accessStatus && requested.cursor && previous?.request.load === requested.load ? previous : null;
          return {
            request: requested,
            items: keep?.items ?? [],
            nextCursor: keep?.nextCursor ?? null,
            error: error instanceof Error ? error.message : 'No se pudieron cargar los datos.',
            accessStatus,
          };
        });
      });
    return () => controller.abort();
  }, [requested, keyOf]);

  const current = load && result?.request.load === load && (requested.cursor || result.request === requested) ? result : null;
  const loading = Boolean(load && result?.request !== requested);
  return {
    items: current?.items ?? [],
    hasMore: Boolean(current?.nextCursor),
    loading,
    error: loading ? null : current?.error ?? null,
    accessStatus: current?.accessStatus ?? null,
    loadMore: () => {
      if (!loading && current?.nextCursor) setRequested({ load, cursor: current.nextCursor });
    },
    retry: () => { if (!loading) setRequested(current?.accessStatus ? { load } : { ...requested }); },
    reload: () => setRequested({ load }),
  };
}
