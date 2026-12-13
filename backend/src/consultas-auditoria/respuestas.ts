import { ACCIONES, instante, uuid } from './validacion.js';
function exigir(valor: unknown): asserts valor { if (!valor) throw new Error('Respuesta interna no válida'); }
function objeto(valor: unknown): Record<string, unknown> { exigir(valor !== null && typeof valor === 'object' && !Array.isArray(valor)); return valor as Record<string, unknown>; }
function claves(valor: Record<string, unknown>, esperadas: readonly string[]) { exigir(Object.keys(valor).length === esperadas.length && esperadas.every(clave => Object.hasOwn(valor, clave))); }
const ROLES = ['civic', 'admin', 'administrative', 'department', 'team', 'technician', 'analyst'];
const RESUMEN = ['eventId', 'incidentId', 'incidentVersion', 'action', 'actor', 'occurredAt', 'receivedAt'];
function actor(valor: unknown) {
  const a = objeto(valor);
  if (a.type === 'user') { claves(a, ['type', 'id', 'role']); exigir(typeof a.id === 'string'); uuid(a.id); exigir(typeof a.role === 'string' && ROLES.includes(a.role)); }
  else { claves(a, ['type', 'id']); exigir(a.type === 'service' && a.id === 'backend.priority'); }
}
function resumen(valor: Record<string, unknown>) {
  exigir(typeof valor.eventId === 'string' && typeof valor.incidentId === 'string');
  uuid(valor.eventId, true); uuid(valor.incidentId);
  exigir(Number.isSafeInteger(valor.incidentVersion) && Number(valor.incidentVersion) > 0);
  exigir(ACCIONES.some(accion => accion === valor.action));
  exigir(instante(valor.occurredAt) && instante(valor.receivedAt)); actor(valor.actor);
}
function valorCambio(clave: string, valor: unknown): boolean {
  if (valor === null) return true;
  if (clave === 'status') return ['reported', 'validated', 'rejected', 'assigned', 'in_progress', 'resolved', 'reopened', 'closed'].includes(typeof valor === 'string' ? valor : '');
  if (clave === 'priority') return ['low', 'medium', 'high'].includes(typeof valor === 'string' ? valor : '');
  if (clave === 'imageIds') return Array.isArray(valor) && valor.length <= 8 && valor.every(id => { if (typeof id !== 'string') return false; uuid(id); return true; });
  exigir(typeof valor === 'string'); uuid(valor); return true;
}
export function validarDetalle(valor: unknown) {
  const evento = objeto(valor);
  claves(evento, [...RESUMEN, 'schemaVersion', 'correlationId', 'reason', 'changes']); resumen(evento);
  exigir(evento.schemaVersion === 1 && typeof evento.correlationId === 'string'); uuid(evento.correlationId, true);
  if (evento.reason !== null) {
    const motivo = objeto(evento.reason); claves(motivo, ['text', 'truncated']);
    exigir(typeof motivo.text === 'string' && Array.from(motivo.text).length > 0 && Array.from(motivo.text).length <= 1000 && typeof motivo.truncated === 'boolean');
  }
  const cambios = objeto(evento.changes);
  const asignacion = ['departmentId', 'teamId', 'technicianId'];
  const esperados = evento.action === 'incident.created' ? ['status', 'priority', 'categoryId', 'urbanAssetId', ...asignacion] : evento.action === 'incident.status_changed' ? ['status'] : evento.action === 'incident.priority_changed' ? ['priority'] : evento.action === 'incident.images_added' ? ['imageIds'] : [...asignacion, ...(Object.hasOwn(cambios, 'status') ? ['status'] : [])];
  claves(cambios, esperados);
  for (const [clave, valor] of Object.entries(cambios)) { const par = objeto(valor); claves(par, ['before', 'after']); exigir(valorCambio(clave, par.before) && valorCambio(clave, par.after)); }
  return evento;
}
export function validarListado(valor: unknown, limit: number) {
  const listado = objeto(valor); claves(listado, ['items', 'limit', 'nextCursor', 'coverageStartedAt', 'consistency']);
  exigir(listado.limit === limit && Array.isArray(listado.items) && listado.items.length <= limit);
  for (const item of listado.items) { const fila = objeto(item); claves(fila, RESUMEN); resumen(fila); }
  exigir(listado.nextCursor === null || (typeof listado.nextCursor === 'string' && listado.nextCursor.length > 0 && listado.nextCursor.length <= 4096));
  exigir(listado.coverageStartedAt === null || instante(listado.coverageStartedAt)); exigir(listado.consistency === 'eventual');
  return listado;
}
