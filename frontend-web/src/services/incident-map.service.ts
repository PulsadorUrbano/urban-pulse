import { resolveBackendApiUrl } from '../constants/config';
import { PRIORITY_LABELS } from '../constants/incident-labels';
import { INCIDENT_STATUSES } from '../types/incident';
import type {
  IncidentMapBounds,
  IncidentMapCluster,
  IncidentMapPoint,
  IncidentMapQuery,
  IncidentMapResponse,
} from '../types/incident-map';
import {
  bearerHeader,
  buildBackendRejectionMessage,
  fetchWithTimeout,
  isBackendUnavailable,
  isRecord,
  readJson,
  RequestTimeoutError,
} from './http';
import { BackendUnavailableError, IncidentAccessError } from './incident.service';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isCoordinate(value: unknown, maximum: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maximum;
}

function isMapBounds(value: unknown): value is IncidentMapBounds {
  return Array.isArray(value) && value.length === 4
    && isCoordinate(value[0], 180) && isCoordinate(value[1], 90)
    && isCoordinate(value[2], 180) && isCoordinate(value[3], 90)
    // La envolvente de una agrupación puede ser un único punto.
    && value[0] <= value[2] && value[1] <= value[3];
}

function isMapPoint(value: unknown): value is IncidentMapPoint {
  return isRecord(value) && value.type === 'point'
    && typeof value.id === 'string' && UUID_PATTERN.test(value.id)
    && typeof value.title === 'string'
    && INCIDENT_STATUSES.some((status) => status === value.status)
    && typeof value.priority === 'string' && Object.hasOwn(PRIORITY_LABELS, value.priority)
    && (value.categoryId === null || (typeof value.categoryId === 'string' && UUID_PATTERN.test(value.categoryId)))
    && isCoordinate(value.latitude, 90) && isCoordinate(value.longitude, 180)
    && typeof value.createdAt === 'string' && Number.isFinite(Date.parse(value.createdAt))
    && new Date(value.createdAt).toISOString() === value.createdAt;
}

function isMapCluster(value: unknown): value is IncidentMapCluster {
  return isRecord(value) && value.type === 'cluster'
    && typeof value.id === 'string' && value.id.length > 0
    && isCoordinate(value.latitude, 90) && isCoordinate(value.longitude, 180)
    && typeof value.count === 'number' && Number.isSafeInteger(value.count) && value.count > 0
    && (value.priority === undefined || (typeof value.priority === 'string' && Object.hasOwn(PRIORITY_LABELS, value.priority)))
    && isMapBounds(value.bbox);
}

function isMapResponse(value: unknown): value is IncidentMapResponse {
  if (!isRecord(value) || typeof value.limit !== 'number'
    || !Number.isInteger(value.limit) || value.limit < 1 || value.limit > 1000
    || typeof value.truncated !== 'boolean' || !Array.isArray(value.items)
    || value.items.length > value.limit) return false;

  if (value.mode === 'points') return value.items.every(isMapPoint);
  if (value.mode === 'clusters') return value.items.every(isMapCluster);
  return false;
}

export async function fetchMapIncidents(
  token: string,
  query: IncidentMapQuery,
  signal?: AbortSignal,
): Promise<IncidentMapResponse> {
  signal?.throwIfAborted();
  if (!token.trim()) throw new Error('Se requiere una sesión para consultar el mapa.');

  const parameters = new URLSearchParams({ bbox: query.bbox.join(','), zoom: String(query.zoom) });
  if (query.limit !== undefined) parameters.set('limit', String(query.limit));
  const filters = query.filters ?? {};
  // Selección explícita: el mapa no admite orden ni cursor del listado.
  if (filters.status) parameters.set('status', filters.status);
  if (filters.priority) parameters.set('priority', filters.priority);
  if (filters.categoryId) parameters.set('categoryId', filters.categoryId);
  if (filters.from) parameters.set('from', filters.from);
  if (filters.to) parameters.set('to', filters.to);

  let response: Response;
  try {
    response = await fetchWithTimeout(`${resolveBackendApiUrl()}/incidents/map?${parameters}`, {
      method: 'GET', headers: bearerHeader(token), signal,
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof RequestTimeoutError) {
      throw new BackendUnavailableError('El backend tardó demasiado en responder. Inténtalo de nuevo.');
    }
    throw new BackendUnavailableError();
  }

  signal?.throwIfAborted();
  if (isBackendUnavailable(response)) throw new BackendUnavailableError();
  if (!response.ok) {
    const message = await buildBackendRejectionMessage(response, 'No se pudo cargar el mapa de incidencias.');
    signal?.throwIfAborted();
    if (response.status === 401 || response.status === 403) throw new IncidentAccessError(response.status, message);
    throw new Error(message);
  }

  try {
    const result = await readJson(response, isMapResponse, 'GET /incidents/map');
    signal?.throwIfAborted();
    return result;
  } catch (error) {
    // readJson convierte fallos de lectura en errores de contrato; una cancelación sigue siendo cancelación.
    signal?.throwIfAborted();
    throw error;
  }
}
