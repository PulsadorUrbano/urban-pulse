import { resolveBackendApiUrl } from '../constants/config';
import type { FiltrosAuditoria, Granularidad } from '../types/auditoria';
import { bearerHeader, DEFAULT_REQUEST_TIMEOUT_MS, fetchWithTimeout, isRecord, readJson } from './http';
import { esEventoAuditoria, esIndicadoresAuditoria, esListadoAuditoria } from './validacion-auditoria';

export class ErrorAuditoria extends Error {
  readonly codigo: string;
  constructor(public readonly estado: number, public readonly correlacion: string | null = null) {
    super(estado === 401 ? 'Tu sesión ha caducado o ya no está activa. Inicia sesión de nuevo.'
      : estado === 403 ? 'Ya no tienes permiso para consultar auditoría.'
        : estado === 404 ? 'El evento no existe.' : estado === 400 ? 'El servidor ha rechazado los filtros de la consulta.'
          : 'Auditoría no está disponible. Inténtalo de nuevo.');
    this.name = 'ErrorAuditoria';
    this.codigo = estado === 400 ? 'AUDIT_INVALID_QUERY' : estado === 401 ? 'AUDIT_UNAUTHENTICATED'
      : estado === 403 ? 'AUDIT_FORBIDDEN' : estado === 404 ? 'AUDIT_EVENT_NOT_FOUND' : 'AUDIT_UNAVAILABLE';
  }
}
function parametros(filtros: FiltrosAuditoria): URLSearchParams {
  const resultado = new URLSearchParams();
  for (const clave of ['incidentId', 'actorType', 'actorId', 'action', 'from', 'to'] as const) {
    const valor = filtros[clave];
    if (valor) resultado.set(clave, valor);
  }
  return resultado;
}
async function consultar<T>(token: string, ruta: string, query: URLSearchParams,
  validar: (valor: unknown) => valor is T, signal?: AbortSignal): Promise<T> {
  // Mantiene el límite durante la lectura del cuerpo, además del timeout de cabeceras compartido.
  const plazo = AbortSignal.timeout(DEFAULT_REQUEST_TIMEOUT_MS);
  const combinada = signal ? AbortSignal.any([signal, plazo]) : plazo;
  let respuesta: Response;
  try {
    respuesta = await fetchWithTimeout(`${resolveBackendApiUrl()}/audit/${ruta}${query.size ? `?${query}` : ''}`, {
      method: 'GET', headers: bearerHeader(token), cache: 'no-store', signal: combinada,
    });
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof ErrorAuditoria) throw error;
    throw new ErrorAuditoria(503);
  }
  if (!respuesta.ok) {
    let cuerpo: unknown;
    try { cuerpo = await respuesta.json(); } catch { cuerpo = null; }
    signal?.throwIfAborted();
    const correlacion = isRecord(cuerpo) && typeof cuerpo.correlationId === 'string' ? cuerpo.correlationId : null;
    throw new ErrorAuditoria([400, 401, 403, 404].includes(respuesta.status) ? respuesta.status : 503, correlacion);
  }
  let resultado: T;
  try { resultado = await readJson(respuesta, validar, `/audit/${ruta}`); }
  catch (error) {
    signal?.throwIfAborted();
    if (plazo.aborted) throw new ErrorAuditoria(503);
    throw error;
  }
  signal?.throwIfAborted();
  if (plazo.aborted) throw new ErrorAuditoria(503);
  return resultado;
}
export function consultarEventos(token: string, filtros: FiltrosAuditoria, limite: number,
  cursor?: string, signal?: AbortSignal) {
  const query = parametros(filtros);
  query.set('limit', String(limite));
  if (cursor) query.set('cursor', cursor);
  return consultar(token, 'events', query, (valor): valor is import('../types/auditoria').ListadoAuditoria =>
    esListadoAuditoria(valor) && valor.limit === limite, signal);
}
export function consultarDetalle(token: string, evento: string, signal?: AbortSignal) {
  return consultar(token, `events/${encodeURIComponent(evento)}`, new URLSearchParams(), esEventoAuditoria, signal);
}
export function consultarIndicadores(token: string, filtros: FiltrosAuditoria, granularidad: Granularidad,
  signal?: AbortSignal) {
  const query = parametros(filtros);
  query.set('granularity', granularidad);
  return consultar(token, 'statistics', query, (valor): valor is import('../types/auditoria').IndicadoresAuditoria =>
    esIndicadoresAuditoria(valor) && valor.from === filtros.from && valor.to === filtros.to
      && valor.granularity === granularidad, signal);
}
