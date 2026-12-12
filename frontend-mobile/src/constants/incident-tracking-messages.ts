import type { IncidentStatus } from '@/types/incident';

// Frase breve y amable que explica al ciudadano en qué punto está su incidencia
export const INCIDENT_TRACKING_MESSAGES: Record<IncidentStatus, string> = {
  reported: 'Hemos recibido tu reporte y lo revisaremos en breve',
  validated: 'Tu reporte ha sido revisado y confirmado',
  assigned: 'Tu incidencia ya tiene un equipo asignado',
  in_progress: 'Un equipo ya está trabajando en ello',
  resolved: 'Tu incidencia se ha resuelto, gracias por avisar',
  closed: 'Tu incidencia está cerrada. Gracias por tu colaboración',
  rejected: 'El ayuntamiento ha revisado tu reporte y no se va a tramitar',
  reopened: 'Tu incidencia se ha reabierto y volverá a revisarse',
};
