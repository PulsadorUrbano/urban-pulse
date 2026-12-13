import type { Prisma } from '../../generated/prisma/client.js';
import { ErrorEventoInvalido } from './error-evento.js';
import { leerJsonEstricto } from './json-estricto.js';

export const ACCIONES = ['incident.created', 'incident.status_changed', 'incident.priority_changed', 'incident.assignment_changed', 'incident.images_added'] as const;
export type AccionEvento = typeof ACCIONES[number];
export type ActorEvento = { type: 'user'; id: string; role: string } | { type: 'service'; id: 'backend.priority' };
export type ValorCambio = string | null | string[];
export type CambioEvento = { before: ValorCambio; after: ValorCambio };
export interface EventoValidado {
  schemaVersion: 1;
  eventId: string;
  incidentId: string;
  incidentVersion: number;
  action: AccionEvento;
  actor: ActorEvento;
  occurredAt: string;
  correlationId: string;
  reason: { text: string; truncated: boolean } | null;
  changes: Record<string, CambioEvento> & Prisma.InputJsonObject;
}

export interface PropiedadesEvento {
  contentType?: string;
  contentEncoding?: string;
  deliveryMode?: number;
  messageId?: string;
  correlationId?: string;
  type?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ESTADOS = ['reported', 'validated', 'rejected', 'assigned', 'in_progress', 'resolved', 'reopened', 'closed'];
const PRIORIDADES = ['low', 'medium', 'high'];
const ASIGNACION = ['departmentId', 'teamId', 'technicianId'];
function exigir(condicion: unknown): asserts condicion {
  if (!condicion) throw new ErrorEventoInvalido('CONTRATO_INVALIDO');
}
function objeto(valor: unknown): Record<string, unknown> {
  exigir(valor !== null && typeof valor === 'object' && !Array.isArray(valor));
  return valor as Record<string, unknown>;
}
function claves(valor: Record<string, unknown>, esperadas: readonly string[]): void {
  exigir(Object.keys(valor).length === esperadas.length && esperadas.every(clave => Object.hasOwn(valor, clave)));
}
function uuid(valor: unknown, v4 = false): string {
  exigir(typeof valor === 'string' && (v4 ? UUID_V4 : UUID).test(valor));
  return valor;
}
function referencia(valor: unknown): valor is string | null { return valor === null || (typeof valor === 'string' && UUID.test(valor)); }
function imagenes(valor: unknown): valor is string[] {
  return Array.isArray(valor) && valor.length <= 8 && valor.every((id: unknown, indice: number) =>
    typeof id === 'string' && UUID.test(id) && (indice === 0 || valor[indice - 1] < id));
}

export function validarEvento(cuerpo: Buffer, propiedades: PropiedadesEvento): EventoValidado {
  const entrada = objeto(leerJsonEstricto(cuerpo));
  claves(entrada, ['schemaVersion', 'eventId', 'incidentId', 'incidentVersion', 'action', 'actor', 'occurredAt', 'correlationId', 'reason', 'changes']);
  exigir(entrada.schemaVersion === 1 && Number.isSafeInteger(entrada.incidentVersion) && (entrada.incidentVersion as number) > 0);
  const eventId = uuid(entrada.eventId, true);
  const incidentId = uuid(entrada.incidentId);
  const correlationId = uuid(entrada.correlationId, true);
  exigir(typeof entrada.action === 'string' && ACCIONES.includes(entrada.action as AccionEvento));
  const action = entrada.action as AccionEvento;
  const fecha = entrada.occurredAt;
  exigir(typeof fecha === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(fecha));
  exigir(Number.isFinite(Date.parse(fecha)) && new Date(fecha).toISOString() === fecha);
  const actorEntrada = objeto(entrada.actor);
  let actor: ActorEvento;
  if (actorEntrada.type === 'service') {
    claves(actorEntrada, ['type', 'id']);
    exigir(actorEntrada.id === 'backend.priority' && action === 'incident.priority_changed');
    actor = { type: 'service', id: 'backend.priority' };
  } else {
    claves(actorEntrada, ['type', 'id', 'role']);
    exigir(actorEntrada.type === 'user');
    const roles = action === 'incident.created' || action === 'incident.images_added' ? ['civic']
      : action === 'incident.priority_changed' ? ['admin', 'administrative']
      : action === 'incident.assignment_changed' ? ['admin', 'administrative', 'department']
      : ['admin', 'administrative', 'department', 'team', 'technician'];
    exigir(typeof actorEntrada.role === 'string' && roles.includes(actorEntrada.role));
    actor = { type: 'user', id: uuid(actorEntrada.id), role: actorEntrada.role };
  }
  let reason: EventoValidado['reason'] = null;
  if (action === 'incident.created' || action === 'incident.images_added') exigir(entrada.reason === null);
  else if (entrada.reason === null) exigir(action === 'incident.assignment_changed');
  else {
    const motivo = objeto(entrada.reason);
    claves(motivo, ['text', 'truncated']);
    exigir(typeof motivo.text === 'string' && motivo.text.trim().length > 0 && motivo.text.trimStart() === motivo.text && typeof motivo.truncated === 'boolean');
    // El productor recorta extremos ANTES de truncar: el corte puede terminar en blanco.
    if (!motivo.truncated) exigir(motivo.text.trimEnd() === motivo.text);
    const longitud = Array.from(motivo.text).length;
    exigir(longitud <= 1000 && (!motivo.truncated || longitud === 1000));
    reason = { text: motivo.text, truncated: motivo.truncated };
  }
  const cambiosEntrada = objeto(entrada.changes);
  const esperados = action === 'incident.created' ? ['status', 'priority', 'categoryId', 'urbanAssetId', ...ASIGNACION]
    : action === 'incident.status_changed' ? ['status'] : action === 'incident.priority_changed' ? ['priority']
    : action === 'incident.images_added' ? ['imageIds'] : [...ASIGNACION, ...(Object.hasOwn(cambiosEntrada, 'status') ? ['status'] : [])];
  claves(cambiosEntrada, esperados);
  const changes: EventoValidado['changes'] = {};
  for (const campo of esperados) {
    const par = objeto(cambiosEntrada[campo]);
    claves(par, ['before', 'after']);
    const { before, after } = par;
    if (action === 'incident.created') {
      exigir(before === null);
      if (campo === 'status') exigir(after === 'reported');
      else if (campo === 'priority') exigir(after === 'low');
      else if (ASIGNACION.includes(campo)) exigir(after === null);
      else exigir(referencia(after));
    } else if (campo === 'status') {
      exigir(typeof before === 'string' && ESTADOS.includes(before) && typeof after === 'string' && ESTADOS.includes(after) && before !== after);
      if (action === 'incident.assignment_changed') exigir(after === 'assigned');
    } else if (campo === 'priority') {
      exigir(typeof before === 'string' && PRIORIDADES.includes(before) && typeof after === 'string' && PRIORIDADES.includes(after));
    } else if (campo === 'imageIds') {
      exigir(imagenes(before) && imagenes(after) && after.length > before.length && before.every(id => after.includes(id)));
    } else {
      exigir(referencia(before) && referencia(after));
      if (campo !== 'technicianId') exigir(after !== null);
    }
    changes[campo] = { before: before as ValorCambio, after: after as ValorCambio };
  }
  if (propiedades.contentType !== 'application/json' || propiedades.contentEncoding !== 'utf-8' || propiedades.deliveryMode !== 2 || propiedades.messageId !== eventId || propiedades.correlationId !== correlationId || propiedades.type !== action) {
    throw new ErrorEventoInvalido('TRANSPORTE_INVALIDO');
  }
  return { schemaVersion: 1, eventId, incidentId, incidentVersion: entrada.incidentVersion as number, action, actor, occurredAt: fecha, correlationId, reason, changes };
}
