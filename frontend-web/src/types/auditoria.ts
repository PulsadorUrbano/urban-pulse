export const ACCIONES_AUDITORIA = [
  'incident.created', 'incident.status_changed', 'incident.priority_changed',
  'incident.assignment_changed', 'incident.images_added',
] as const;
export type AccionAuditoria = typeof ACCIONES_AUDITORIA[number];
export type RolHistorico = 'civic' | 'admin' | 'administrative' | 'department' | 'team' | 'technician' | 'analyst';
export type ActorAuditoria = { type: 'user'; id: string; role: RolHistorico }
  | { type: 'service'; id: 'backend.priority' };
export type Granularidad = 'day' | 'week' | 'month';
export interface FiltrosAuditoria {
  incidentId?: string;
  actorType?: 'user' | 'service';
  actorId?: string;
  action?: AccionAuditoria;
  from?: string;
  to?: string;
}
export interface ResumenAuditoria {
  eventId: string;
  incidentId: string;
  incidentVersion: number;
  action: AccionAuditoria;
  actor: ActorAuditoria;
  occurredAt: string;
  receivedAt: string;
}
export type CampoCambio = 'status' | 'priority' | 'categoryId' | 'urbanAssetId'
  | 'departmentId' | 'teamId' | 'technicianId' | 'imageIds';
export type ValorCambio = string | string[] | null;
export interface ParCambio { before: ValorCambio; after: ValorCambio }
export interface EventoAuditoria extends ResumenAuditoria {
  schemaVersion: 1;
  correlationId: string;
  reason: { text: string; truncated: boolean } | null;
  changes: Partial<Record<CampoCambio, ParCambio>>;
}
export interface CoberturaAuditoria { coverageStartedAt: string | null; consistency: 'eventual' }
export interface ListadoAuditoria extends CoberturaAuditoria {
  items: ResumenAuditoria[];
  limit: number;
  nextCursor: string | null;
}
export interface IndicadoresAuditoria extends CoberturaAuditoria {
  total: number;
  byAction: { action: AccionAuditoria; count: number }[];
  series: { start: string; end: string; count: number }[];
  from: string;
  to: string;
  granularity: Granularidad;
}
