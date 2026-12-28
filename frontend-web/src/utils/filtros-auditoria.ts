import { ACCIONES_AUDITORIA, type FiltrosAuditoria } from '../types/auditoria';
import { esDiaUtc, esUuid } from '../services/validacion-auditoria';

export interface BorradorAuditoria {
  incidentId: string; actorType: string; actorId: string; action: string; from: string; to: string;
}
export type ErroresFiltros = Partial<Record<keyof BorradorAuditoria, string>>;
export function filtrosIniciales(ahora = new Date()): BorradorAuditoria {
  const to = ahora.toISOString().slice(0, 10);
  const from = new Date(Date.parse(`${to}T00:00:00.000Z`) - 29 * 86400000).toISOString().slice(0, 10);
  return { incidentId: '', actorType: '', actorId: '', action: '', from, to };
}
export function validarFiltros(borrador: BorradorAuditoria): { filtros?: FiltrosAuditoria; errores: ErroresFiltros } {
  const errores: ErroresFiltros = {};
  const filtros: FiltrosAuditoria = {};
  if (borrador.incidentId.trim()) {
    if (!esUuid(borrador.incidentId.trim())) errores.incidentId = 'Introduce un UUID válido.';
    else filtros.incidentId = borrador.incidentId.trim().toLowerCase();
  }
  if (borrador.actorType) {
    if (borrador.actorType !== 'user' && borrador.actorType !== 'service') errores.actorType = 'Selecciona un tipo válido.';
    else filtros.actorType = borrador.actorType;
  }
  if (borrador.actorId.trim()) {
    const id = borrador.actorId.trim();
    if (!filtros.actorType) errores.actorId = 'Selecciona el tipo de actor antes de indicar su identidad.';
    else if (filtros.actorType === 'user' && !esUuid(id)) errores.actorId = 'El usuario debe identificarse mediante UUID.';
    else if (filtros.actorType === 'service' && id !== 'backend.priority') errores.actorId = 'El servicio admitido es backend.priority.';
    else filtros.actorId = id.toLowerCase();
  }
  if (borrador.action) {
    const accion = ACCIONES_AUDITORIA.find((valor) => valor === borrador.action);
    if (!accion) errores.action = 'Selecciona una acción admitida.';
    else filtros.action = accion;
  }
  for (const campo of ['from', 'to'] as const) {
    if (!esDiaUtc(borrador[campo])) errores[campo] = 'Introduce un día real con formato AAAA-MM-DD.';
    else filtros[campo] = borrador[campo];
  }
  if (filtros.from && filtros.to) {
    if (filtros.from > filtros.to) errores.to = 'La fecha final debe ser igual o posterior a la inicial.';
    else if ((Date.parse(filtros.to) - Date.parse(filtros.from)) / 86400000 + 1 > 366) {
      errores.to = 'Selecciona un máximo de 366 días naturales inclusive.';
    }
  }
  return Object.keys(errores).length ? { errores } : { filtros, errores };
}
