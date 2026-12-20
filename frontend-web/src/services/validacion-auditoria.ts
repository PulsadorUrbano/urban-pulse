import { ACCIONES_AUDITORIA, type EventoAuditoria, type IndicadoresAuditoria,
  type ListadoAuditoria, type ResumenAuditoria } from '../types/auditoria';
import { isRecord } from './http';

export function esUuid(valor: unknown, v4 = false): valor is string {
  return typeof valor === 'string' && (v4
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    : /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i).test(valor);
}
export function esDiaUtc(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor < '0001-01-01') return false;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}
function esInstante(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(valor)
    || valor.startsWith('0000')) return false;
  const fecha = new Date(valor);
  return Number.isFinite(fecha.getTime()) && fecha.toISOString() === valor;
}
const ROLES = ['civic', 'admin', 'administrative', 'department', 'team', 'technician', 'analyst'];
function claves(valor: Record<string, unknown>, esperadas: readonly string[]): boolean {
  return Object.keys(valor).length === esperadas.length && esperadas.every((clave) => Object.hasOwn(valor, clave));
}
function entero(valor: unknown): valor is number { return Number.isSafeInteger(valor) && Number(valor) >= 0; }
function actor(valor: unknown): boolean {
  return isRecord(valor) && (valor.type === 'service'
    ? claves(valor, ['type', 'id']) && valor.id === 'backend.priority'
    : claves(valor, ['type', 'id', 'role']) && valor.type === 'user' && esUuid(valor.id)
      && typeof valor.role === 'string' && ROLES.includes(valor.role));
}
const RESUMEN = ['eventId', 'incidentId', 'incidentVersion', 'action', 'actor', 'occurredAt', 'receivedAt'];
function resumen(valor: unknown): valor is ResumenAuditoria {
  return isRecord(valor) && esUuid(valor.eventId, true) && esUuid(valor.incidentId)
    && entero(valor.incidentVersion) && valor.incidentVersion > 0
    && ACCIONES_AUDITORIA.some((accion) => accion === valor.action) && actor(valor.actor)
    && esInstante(valor.occurredAt) && esInstante(valor.receivedAt);
}
function cobertura(valor: Record<string, unknown>): boolean {
  return valor.consistency === 'eventual' && (valor.coverageStartedAt === null || esInstante(valor.coverageStartedAt));
}
export function esListadoAuditoria(valor: unknown): valor is ListadoAuditoria {
  return isRecord(valor) && claves(valor, ['items', 'limit', 'nextCursor', 'coverageStartedAt', 'consistency'])
    && entero(valor.limit) && valor.limit >= 1 && valor.limit <= 100 && cobertura(valor)
    && Array.isArray(valor.items) && valor.items.length <= valor.limit
    && valor.items.every((fila) => isRecord(fila) && claves(fila, RESUMEN) && resumen(fila))
    && (valor.nextCursor === null || (typeof valor.nextCursor === 'string'
      && valor.nextCursor.length > 0 && valor.nextCursor.length <= 4096));
}
function valorCambio(clave: string, valor: unknown): boolean {
  if (valor === null) return true;
  if (clave === 'status') return ['reported', 'validated', 'rejected', 'assigned', 'in_progress',
    'resolved', 'reopened', 'closed'].some((estado) => estado === valor);
  if (clave === 'priority') return ['low', 'medium', 'high'].some((prioridad) => prioridad === valor);
  if (clave === 'imageIds') return Array.isArray(valor) && valor.length <= 8 && valor.every((id) => esUuid(id))
    && new Set(valor).size === valor.length;
  return esUuid(valor);
}
export function esEventoAuditoria(valor: unknown): valor is EventoAuditoria {
  if (!isRecord(valor) || !claves(valor, [...RESUMEN, 'schemaVersion', 'correlationId', 'reason', 'changes'])
    || !resumen(valor) || valor.schemaVersion !== 1 || !esUuid(valor.correlationId, true)) return false;
  if (valor.reason !== null && (!isRecord(valor.reason) || !claves(valor.reason, ['text', 'truncated'])
    || typeof valor.reason.text !== 'string' || Array.from(valor.reason.text).length < 1
    || Array.from(valor.reason.text).length > 1000 || typeof valor.reason.truncated !== 'boolean'
    || (valor.reason.truncated && Array.from(valor.reason.text).length !== 1000))) return false;
  const cambios = valor.changes;
  if (!isRecord(cambios)) return false;
  const asignacion = ['departmentId', 'teamId', 'technicianId'];
  const esperados = valor.action === 'incident.created' ? ['status', 'priority', 'categoryId', 'urbanAssetId', ...asignacion]
    : valor.action === 'incident.status_changed' ? ['status'] : valor.action === 'incident.priority_changed' ? ['priority']
      : valor.action === 'incident.images_added' ? ['imageIds']
        : [...asignacion, ...(Object.hasOwn(cambios, 'status') ? ['status'] : [])];
  return claves(cambios, esperados) && Object.entries(cambios).every(([clave, par]) => isRecord(par)
    && claves(par, ['before', 'after']) && valorCambio(clave, par.before) && valorCambio(clave, par.after));
}
export function esIndicadoresAuditoria(valor: unknown): valor is IndicadoresAuditoria {
  if (!isRecord(valor) || !claves(valor, ['total', 'byAction', 'series', 'from', 'to', 'granularity',
    'coverageStartedAt', 'consistency']) || !entero(valor.total) || !cobertura(valor)
    || !esDiaUtc(valor.from) || !esDiaUtc(valor.to) || valor.from > valor.to
    || !['day', 'week', 'month'].some((g) => g === valor.granularity)
    || !Array.isArray(valor.byAction) || valor.byAction.length !== 5
    || !Array.isArray(valor.series) || valor.series.length < 1 || valor.series.length > 366) return false;
  if (!valor.byAction.every((fila, i) => isRecord(fila) && claves(fila, ['action', 'count'])
    && fila.action === ACCIONES_AUDITORIA[i] && entero(fila.count))) return false;
  let previo = `${valor.from}T00:00:00.000Z`;
  let periodo = new Date(previo);
  const hasta = new Date(`${valor.to}T00:00:00.000Z`).getTime() + 86400000;
  if ((hasta - periodo.getTime()) / 86400000 > 366) return false;
  if (valor.granularity === 'week') periodo.setUTCDate(periodo.getUTCDate() - (periodo.getUTCDay() + 6) % 7);
  if (valor.granularity === 'month') periodo.setUTCDate(1);
  for (const fila of valor.series) {
    if (!isRecord(fila) || !claves(fila, ['start', 'end', 'count']) || !entero(fila.count)
      || fila.start !== previo) return false;
    const siguiente = new Date(periodo);
    if (valor.granularity === 'month') siguiente.setUTCMonth(siguiente.getUTCMonth() + 1);
    else siguiente.setUTCDate(siguiente.getUTCDate() + (valor.granularity === 'week' ? 7 : 1));
    const fin = new Date(Math.min(siguiente.getTime(), hasta)).toISOString();
    if (fila.end !== fin || fin <= previo) return false;
    previo = fin;
    periodo = siguiente;
  }
  return previo === new Date(hasta).toISOString()
    && valor.byAction.reduce((suma, fila) => suma + BigInt(fila.count), 0n) === BigInt(valor.total)
    && valor.series.reduce((suma, fila) => suma + BigInt(fila.count), 0n) === BigInt(valor.total);
}
