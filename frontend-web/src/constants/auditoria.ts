import type { AccionAuditoria, RolHistorico } from '../types/auditoria';

export const ETIQUETAS_ACCION: Record<AccionAuditoria, string> = {
  'incident.created': 'Creación de incidencia',
  'incident.status_changed': 'Cambio de estado',
  'incident.priority_changed': 'Cambio de prioridad',
  'incident.assignment_changed': 'Cambio de asignación',
  'incident.images_added': 'Incorporación de imágenes',
};
export const ETIQUETAS_ROL: Record<RolHistorico, string> = {
  civic: 'Ciudadanía', admin: 'Administrador', administrative: 'Personal administrativo',
  department: 'Departamento', team: 'Equipo', technician: 'Técnico', analyst: 'Analista',
};
export const CONTROL_AUDITORIA = 'h-10 w-full rounded-md border border-zinc-300 bg-white px-2 text-sm text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus-visible:outline-blue-400';
