import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { IncidentAccessError } from '../services/incident.service';
import { fetchMapIncidents } from '../services/incident-map.service';
import type {
  IncidentMapFilters,
  IncidentMapQuery,
  IncidentMapResponse,
  IncidentMapViewport,
} from '../types/incident-map';
import { canViewIncidentMap, type SessionUser } from '../types/user';

const MAP_DEBOUNCE_MS = 300;

interface MapSession {
  userId: string | null;
  role: SessionUser['role'] | null;
  source: SessionUser['source'] | null;
  token: string | null;
}

interface MapRequest {
  session: MapSession;
  viewport: IncidentMapViewport | null;
  filters: IncidentMapFilters;
  query: IncidentMapQuery | null;
  refresh: number;
}

interface MapResult {
  request: MapRequest;
  data: IncidentMapResponse | null;
  error: string | null;
  accessStatus?: 401 | 403;
}

export function useMapIncidents(
  user: SessionUser | null,
  token: string | null,
  viewport: IncidentMapViewport | null,
  filters: IncidentMapFilters = {},
) {
  const userId = user?.id ?? null;
  const role = user?.role ?? null;
  const source = user?.source ?? null;
  const activeToken = user?.source === 'backend' && canViewIncidentMap(user.role) && token?.trim() ? token : null;
  const session = useMemo(
    () => ({ userId, role, source, token: activeToken }),
    [userId, role, source, activeToken],
  );
  const { status, priority, categoryId, from, to } = filters;
  const criteria = useMemo(
    () => ({ status, priority, categoryId, from, to }),
    [status, priority, categoryId, from, to],
  );
  const [west, south, east, north] = viewport?.bbox ?? [];
  const zoom = viewport?.zoom;
  // Objetos equivalentes no deben reiniciar peticiones ni el debounce.
  const view = useMemo<IncidentMapViewport | null>(() => (
    west === undefined || south === undefined || east === undefined || north === undefined || zoom === undefined
      ? null : { bbox: [west, south, east, north], zoom }
  ), [west, south, east, north, zoom]);
  const [refresh, setRefresh] = useState(0);
  const request = useMemo<MapRequest>(() => ({
    session, viewport: view, filters: criteria, refresh,
    query: session.token && view ? { ...view, filters: criteria } : null,
  }), [session, view, criteria, refresh]);
  const previousRequest = useRef<MapRequest | null>(null);
  const [result, setResult] = useState<MapResult | null>(null);

  useEffect(() => {
    const previous = previousRequest.current;
    previousRequest.current = request;
    const { query } = request;
    const { token: accessToken } = request.session;
    if (!accessToken || !query) return;

    // Solo los movimientos sucesivos esperan; filtros, sesión y refresco son inmediatos.
    const shouldDebounce = previous !== null && previous.query !== null && previous.session === request.session
      && previous.filters === request.filters && previous.refresh === request.refresh
      && previous.viewport !== request.viewport;
    const controller = new AbortController();
    let active = true;
    const load = () => {
      void fetchMapIncidents(accessToken, query, controller.signal)
        .then((data) => {
          if (active && !controller.signal.aborted) setResult({ request, data, error: null });
        })
        .catch((error: unknown) => {
          if (!active || controller.signal.aborted) return;
          setResult({
            request, data: null, accessStatus: error instanceof IncidentAccessError ? error.status : undefined,
            error: error instanceof Error ? error.message : 'No se pudo cargar el mapa de incidencias.',
          });
        });
    };
    const timeoutId = shouldDebounce ? setTimeout(load, MAP_DEBOUNCE_MS) : null;
    if (!shouldDebounce) load();
    return () => {
      active = false;
      if (timeoutId !== null) clearTimeout(timeoutId);
      controller.abort();
    };
  }, [request]);

  // Oculta resultados anteriores desde el render, incluso durante el debounce.
  const current = request.query && result?.request === request ? result : null;
  const canQuery = request.query !== null;
  const loading = canQuery && current === null;
  const error = current?.error ?? null;
  const reload = useCallback(() => {
    if (canQuery) setRefresh((value) => value + 1);
  }, [canQuery]);
  const retry = useCallback(() => {
    if (canQuery && !loading && error !== null) setRefresh((value) => value + 1);
  }, [canQuery, loading, error]);

  return { data: current?.data ?? null, loading, error, accessStatus: current?.accessStatus ?? null, reload, retry };
}
