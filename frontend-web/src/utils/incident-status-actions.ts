import type { ChangeIncidentStatusInput, IncidentDetail } from '../types/incident';
import { isAdministrativeRole, type SessionUser } from '../types/user';

export type IncidentStatusAction = Extract<ChangeIncidentStatusInput['status'], 'in_progress' | 'resolved' | 'closed' | 'reopened'>;

export const STATUS_ACTION_LABELS: Record<IncidentStatusAction, string> = {
  in_progress: 'Poner en curso',
  resolved: 'Resolver incidencia',
  closed: 'Cerrar incidencia',
  reopened: 'Reabrir incidencia',
};

// El expediente fue autorizado por el servidor; cada PATCH vuelve a comprobar alcance y membresía.
export function getIncidentStatusActions(user: SessionUser, incident: IncidentDetail): IncidentStatusAction[] {
  if (user.source !== 'backend') return [];
  if (user.role === 'technician' && incident.technicianId === user.id && incident.teamId) {
    if (incident.status === 'assigned') return ['in_progress'];
    if (incident.status === 'in_progress') return ['resolved'];
  }
  if (isAdministrativeRole(user.role)) {
    if (incident.status === 'resolved') return ['closed', 'reopened'];
    if (incident.status === 'closed') return ['reopened'];
  }
  if (user.role === 'department' && incident.departmentId && incident.status === 'resolved') {
    return ['closed', 'reopened'];
  }
  return [];
}
