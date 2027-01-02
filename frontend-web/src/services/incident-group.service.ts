// Sugerencias de duplicadas y agrupación (backend/src/incidents/controllers/agrupacion.controller.ts).
import { resolveBackendApiUrl } from '../constants/config';
import type {
  CandidateIncident,
  CandidateReasons,
  ChildIncident,
  CursorPage,
  DuplicateCandidate,
  GroupedIncident,
  MergeInput,
  MergeResult,
  SplitInput,
} from '../types/incident-group';
import {
  bearerHeader,
  extractBackendErrorMessage,
  fetchWithTimeout,
  isRecord,
  readJson,
  readResponseText,
  RequestTimeoutError,
} from './http';
import {
  BackendUnavailableError,
  IncidentAccessError,
  IncidentConflictError,
  isIncidentPriority,
  isIncidentStatus,
  isUrbanContext,
} from './incident.service';

const incidentsEndpoint = (): string => `${resolveBackendApiUrl()}/incidents`;

function isCandidateIncident(value: unknown): value is CandidateIncident {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.title === 'string'
    && isIncidentStatus(value.status)
    && isIncidentPriority(value.priority)
    && typeof value.createdAt === 'string';
}

function isNullableBoolean(value: unknown): value is boolean | null {
  return value === null || typeof value === 'boolean';
}

function isCandidateReasons(value: unknown): value is CandidateReasons {
  return isRecord(value)
    && isNullableBoolean(value.sameUrbanAsset)
    && isNullableBoolean(value.sameCategory)
    && typeof value.distanceMeters === 'number'
    && typeof value.hoursApart === 'number'
    && typeof value.textSimilarity === 'number';
}

function isDuplicateCandidate(value: unknown): value is DuplicateCandidate {
  return isRecord(value)
    && isCandidateIncident(value.principal)
    && isCandidateIncident(value.child)
    && isCandidateReasons(value.reasons);
}

function isGroupedIncident(value: unknown): value is GroupedIncident {
  return isCandidateIncident(value) && 'version' in value && typeof value.version === 'number';
}

function isChildIncident(value: unknown): value is ChildIncident {
  return isGroupedIncident(value)
    && 'urbanContext' in value
    && (value.urbanContext === null || isUrbanContext(value.urbanContext));
}

function isMergeResult(value: unknown): value is MergeResult {
  return isRecord(value) && isGroupedIncident(value.principal) && isGroupedIncident(value.child);
}

function isPageOf<T>(isItem: (value: unknown) => value is T) {
  return (value: unknown): value is CursorPage<T> => isRecord(value)
    && Array.isArray(value.items)
    && value.items.every(isItem)
    && (value.nextCursor === null || typeof value.nextCursor === 'string');
}

async function request(path: string, token: string, init: RequestInit, genericMessage: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetchWithTimeout(`${incidentsEndpoint()}${path}`, {
      ...init,
      headers: { ...bearerHeader(token), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new BackendUnavailableError(
      error instanceof RequestTimeoutError ? 'El backend tardó demasiado en responder. Inténtalo de nuevo.' : undefined,
    );
  }
  if (response.ok) return response;

  const backendMessage = extractBackendErrorMessage(await readResponseText(response).catch(() => ''));
  if (response.status === 401 || response.status === 403) {
    throw new IncidentAccessError(response.status, backendMessage ?? 'No tienes permiso para agrupar incidencias.');
  }
  if (response.status === 409) throw new IncidentConflictError(backendMessage ?? genericMessage);
  // Un 503 con mensaje lo envía el propio backend, por ejemplo si la agrupación está desactivada.
  if ([502, 503, 504].includes(response.status) && !backendMessage) throw new BackendUnavailableError();
  throw new Error(backendMessage ?? genericMessage);
}

function queryOf(cursor?: string): string {
  return cursor ? `?${new URLSearchParams({ cursor })}` : '';
}

export async function fetchDuplicateCandidates(
  token: string, cursor?: string, signal?: AbortSignal,
): Promise<CursorPage<DuplicateCandidate>> {
  const response = await request(
    `/duplicate-candidates${queryOf(cursor)}`, token, { signal }, 'No se pudieron cargar las sugerencias.',
  );
  return readJson(response, isPageOf(isDuplicateCandidate), 'GET /incidents/duplicate-candidates');
}

export async function fetchIncidentChildren(
  id: string, token: string, cursor?: string, signal?: AbortSignal,
): Promise<CursorPage<ChildIncident>> {
  const response = await request(
    `/${encodeURIComponent(id)}/children${queryOf(cursor)}`, token, { signal }, 'No se pudieron cargar las incidencias agrupadas.',
  );
  return readJson(response, isPageOf(isChildIncident), 'GET /incidents/:id/children');
}

export async function mergeIncidents(principalId: string, input: MergeInput, token: string): Promise<MergeResult> {
  const response = await request(
    `/${encodeURIComponent(principalId)}/merge`, token,
    { method: 'POST', body: JSON.stringify(input) }, 'No se pudieron unir las incidencias.',
  );
  return readJson(response, isMergeResult, 'POST /incidents/:id/merge');
}

export async function splitIncident(
  principalId: string, childId: string, input: SplitInput, token: string,
): Promise<MergeResult> {
  const response = await request(
    `/${encodeURIComponent(principalId)}/children/${encodeURIComponent(childId)}/split`, token,
    { method: 'POST', body: JSON.stringify(input) }, 'No se pudo separar la incidencia.',
  );
  return readJson(response, isMergeResult, 'POST /incidents/:id/children/:childId/split');
}
