// Incidencias del panel web contra el backend real (backend/src/incidents/incidents.controller.ts).
// Mismos nombres de función y errores que frontend-mobile/src/services/incident.service.ts.
import { resolveBackendApiUrl } from '../constants/config';
import {
  INCIDENT_STATUSES,
  type ChangeIncidentPriorityInput,
  type ChangeIncidentStatusInput,
  type CreatedIncidentImage,
  type IncidentCategory,
  type IncidentDetail,
  type IncidentLocation,
  type IncidentPageFilters,
  type IncidentPriority,
  type IncidentStatus,
  type IncidentSummary,
  type UrbanContextSummary,
} from '../types/incident';
import {
  bearerHeader,
  buildBackendRejectionMessage,
  extractBackendErrorMessage,
  fetchWithTimeout,
  isBackendUnavailable,
  isRecord,
  readJson,
  readResponseText,
  RequestTimeoutError,
} from './http';

const incidentsEndpoint = (): string => `${resolveBackendApiUrl()}/incidents`;

const INCIDENT_PRIORITIES: readonly IncidentPriority[] = ['low', 'medium', 'high'];
const IMAGE_MIME_TYPES: readonly CreatedIncidentImage['mimeType'][] = ['image/jpeg', 'image/png', 'image/webp'];

// La incidencia no existe (404). Nunca se reintenta ni se simula.
export class IncidentNotFoundError extends Error {
  constructor(message = 'La incidencia solicitada no existe.') {
    super(message);
    this.name = 'IncidentNotFoundError';
  }
}

export class IncidentAccessError extends Error {
  constructor(readonly status: 401 | 403, message: string) {
    super(message);
    this.name = 'IncidentAccessError';
  }
}

// El backend rechaza el cambio por el estado actual de la incidencia (409).
export class IncidentConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IncidentConflictError';
  }
}

// No hay conexión con el backend (error de red, timeout o 502/503/504 del proxy).
export class BackendUnavailableError extends Error {
  constructor(message = 'No se ha podido conectar con el backend. Inténtalo de nuevo cuando esté disponible.') {
    super(message);
    this.name = 'BackendUnavailableError';
  }
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isIncidentLocation(value: unknown): value is IncidentLocation {
  return (
    isRecord(value) &&
    isNullableNumber(value.latitude) &&
    isNullableNumber(value.longitude) &&
    isNullableNumber(value.accuracy) &&
    typeof value.createdAt === 'string'
  );
}

function isIncidentImage(value: unknown): value is CreatedIncidentImage {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.url === 'string' &&
    typeof value.mimeType === 'string' &&
    (IMAGE_MIME_TYPES as readonly string[]).includes(value.mimeType) &&
    typeof value.createdAt === 'string'
  );
}

export function isIncidentStatus(value: unknown): value is IncidentStatus {
  return INCIDENT_STATUSES.some((status) => status === value);
}

export function isIncidentPriority(value: unknown): value is IncidentPriority {
  return INCIDENT_PRIORITIES.some((priority) => priority === value);
}

export function isUrbanContext(value: unknown): value is UrbanContextSummary {
  return isRecord(value)
    && isNullableString(value.weather)
    && isNullableString(value.traffic)
    && isNullableString(value.mobility)
    && isNullableString(value.environment)
    && isNullableNumber(value.demography);
}

export function isIncidentDetail(value: unknown): value is IncidentDetail {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    isNullableString(value.description) &&
    typeof value.civicId === 'string' &&
    isNullableString(value.categoryId) &&
    isNullableString(value.category) &&
    isNullableString(value.urbanAssetId) &&
    isNullableString(value.departmentId) &&
    isNullableString(value.teamId) &&
    isNullableString(value.technicianId) &&
    isIncidentLocation(value.location) &&
    Array.isArray(value.images) &&
    value.images.every(isIncidentImage) &&
    isIncidentStatus(value.status) &&
    isIncidentPriority(value.priority) &&
    typeof value.createdAt === 'string' &&
    (value.urbanContext === undefined || value.urbanContext === null || isUrbanContext(value.urbanContext)) &&
    (value.principalId === undefined || isNullableString(value.principalId)) &&
    (value.childrenCount === undefined || typeof value.childrenCount === 'number') &&
    (value.version === undefined || typeof value.version === 'number')
  );
}

async function sendToBackend(url: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetchWithTimeout(url, init);
  } catch (error) {
    if (error instanceof RequestTimeoutError) {
      throw new BackendUnavailableError('El backend tardó demasiado en responder. Inténtalo de nuevo.');
    }
    throw new BackendUnavailableError();
  }
  if (isBackendUnavailable(response)) {
    throw new BackendUnavailableError();
  }
  return response;
}

function isIncidentSummary(value: unknown): value is IncidentSummary {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.title === 'string'
    && INCIDENT_STATUSES.some((status) => status === value.status)
    && typeof value.createdAt === 'string'
    && (value.priority === undefined || INCIDENT_PRIORITIES.some((priority) => priority === value.priority));
}

function isIncidentSummaryList(value: unknown): value is IncidentSummary[] {
  return Array.isArray(value) && value.every(isIncidentSummary);
}

export async function fetchIncidentPage(token: string, cursor?: string, filters: IncidentPageFilters = {}, signal?: AbortSignal, worklist = false): Promise<{
  items: IncidentSummary[];
  nextCursor: string | null;
}> {
  const parameters = new URLSearchParams();
  if (cursor) parameters.set('cursor', cursor);
  if (filters.status) parameters.set('status', filters.status);
  if (filters.from) parameters.set('from', filters.from);
  if (filters.to) parameters.set('to', filters.to);
  if (filters.order) parameters.set('order', filters.order);
  if (filters.priority) parameters.set('priority', filters.priority);
  if (filters.categoryId) parameters.set('categoryId', filters.categoryId);
  const query = parameters.size ? `?${parameters}` : '';
  const response = await sendToBackend(`${incidentsEndpoint()}${worklist ? '/worklist' : ''}${query}`, {
    method: 'GET', signal,
    headers: bearerHeader(token),
  });
  if (response.status === 401 || response.status === 403) {
    throw new IncidentAccessError(response.status, await buildBackendRejectionMessage(response, 'Acceso denegado.'));
  }
  if (!response.ok) {
    throw new Error(await buildBackendRejectionMessage(response, 'No se pudo cargar el listado de incidencias.'));
  }
  const items = await readJson(response, (value): value is IncidentSummary[] =>
    isIncidentSummaryList(value) && (!worklist || value.every((item) => item.priority !== undefined)),
  worklist ? 'GET /incidents/worklist' : 'GET /incidents');
  return { items, nextCursor: response.headers.get('X-Next-Cursor') || null };
}

function isIncidentCategoryList(value: unknown): value is IncidentCategory[] {
  return Array.isArray(value) && value.every((category: unknown) => (
    isRecord(category)
    && typeof category.id === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(category.id)
    && typeof category.name === 'string'
    && category.name.trim().length > 0
    && typeof category.createdAt === 'string'
    && Number.isFinite(Date.parse(category.createdAt))
  ));
}

export async function fetchIncidentCategories(): Promise<IncidentCategory[]> {
  const response = await sendToBackend(`${resolveBackendApiUrl()}/categories`, { method: 'GET' });
  if (!response.ok) {
    throw new Error(await buildBackendRejectionMessage(response, 'No se pudo cargar el catálogo de categorías.'));
  }
  return readJson(response, isIncidentCategoryList, 'GET /categories');
}

// Obtiene el detalle de una incidencia (GET /incidents/:id).
export async function fetchIncidentById(id: string, token: string, signal?: AbortSignal): Promise<IncidentDetail> {
  const response = await sendToBackend(`${incidentsEndpoint()}/${encodeURIComponent(id)}`, {
    method: 'GET', signal,
    headers: bearerHeader(token),
  });

  if (response.status === 401 || response.status === 403) {
    throw new IncidentAccessError(response.status, await buildBackendRejectionMessage(response, 'Acceso a incidencia denegado.'));
  }
  if (response.status === 404) throw new IncidentNotFoundError();
  if (!response.ok) {
    throw new Error(await buildBackendRejectionMessage(response, 'No se pudo obtener la incidencia.'));
  }
  return readJson(response, isIncidentDetail, 'GET /incidents/:id');
}

async function patchIncident(
  id: string,
  path: 'status' | 'priority',
  body: ChangeIncidentStatusInput | ChangeIncidentPriorityInput,
  token: string,
  genericMessage: string,
): Promise<IncidentDetail> {
  const response = await sendToBackend(`${incidentsEndpoint()}/${encodeURIComponent(id)}/${path}`, {
    method: 'PATCH',
    headers: { ...bearerHeader(token), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (response.status === 401 || response.status === 403) {
    throw new IncidentAccessError(response.status, await buildBackendRejectionMessage(response, 'Acceso a incidencia denegado.'));
  }
  if (response.status === 404) throw new IncidentNotFoundError();
  if (response.status === 409) {
    const backendMessage = extractBackendErrorMessage(await readResponseText(response));
    throw new IncidentConflictError(backendMessage ?? genericMessage);
  }
  if (!response.ok) {
    throw new Error(await buildBackendRejectionMessage(response, genericMessage));
  }
  return readJson(response, isIncidentDetail, `PATCH /incidents/:id/${path}`);
}

// Cambia el estado de una incidencia con motivo (PATCH /incidents/:id/status).
export function changeIncidentStatus(id: string, input: ChangeIncidentStatusInput, token: string): Promise<IncidentDetail> {
  return patchIncident(id, 'status', input, token, 'No se pudo cambiar el estado de la incidencia.');
}

// Asigna la prioridad de una incidencia validada (PATCH /incidents/:id/priority).
export function changeIncidentPriority(id: string, input: ChangeIncidentPriorityInput, token: string): Promise<IncidentDetail> {
  return patchIncident(id, 'priority', input, token, 'No se pudo asignar la prioridad de la incidencia.');
}
