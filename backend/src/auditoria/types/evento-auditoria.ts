import type {
  IncidentPriority,
  IncidentStatus,
  profile_role,
} from '../../generated/prisma/enums.js';

export type ActorAuditoria =
  | { type: 'user'; id: string; role: RolProductorAuditoria }
  | { type: 'service'; id: 'backend.priority' };

/** Conjunto histórico v1; añadir roles lectores no amplía los productores. */
export type RolProductorAuditoria = Extract<
  profile_role,
  | 'civic'
  | 'admin'
  | 'administrative'
  | 'department'
  | 'team'
  | 'technician'
  | 'analyst'
>;

export function esRolProductorAuditoria(
  rol: profile_role,
): rol is RolProductorAuditoria {
  return [
    'civic',
    'admin',
    'administrative',
    'department',
    'team',
    'technician',
    'analyst',
  ].includes(rol);
}

type Cambio<T> = { before: T; after: T };
type Asignacion = {
  departmentId: Cambio<string | null>;
  teamId: Cambio<string | null>;
  technicianId: Cambio<string | null>;
};

export type CambioAuditable =
  | {
      action: 'incident.created';
      changes: Asignacion & {
        status: Cambio<IncidentStatus | null>;
        priority: Cambio<IncidentPriority | null>;
        categoryId: Cambio<string | null>;
        urbanAssetId: Cambio<string | null>;
      };
    }
  | {
      action: 'incident.status_changed';
      changes: { status: Cambio<IncidentStatus> };
    }
  | {
      action: 'incident.priority_changed';
      changes: { priority: Cambio<IncidentPriority> };
    }
  | {
      action: 'incident.assignment_changed';
      changes: Asignacion & { status?: Cambio<IncidentStatus> };
    }
  | {
      action: 'incident.images_added';
      changes: { imageIds: Cambio<string[]> };
    };

export type EventoAuditoria = CambioAuditable & {
  schemaVersion: 1;
  eventId: string;
  incidentId: string;
  incidentVersion: number;
  actor: ActorAuditoria;
  occurredAt: string;
  correlationId: string;
  reason: { text: string; truncated: boolean } | null;
};
