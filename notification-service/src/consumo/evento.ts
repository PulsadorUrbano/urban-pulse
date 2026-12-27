interface Cambio<T> {
  readonly before: T;
  readonly after: T;
}

/** Parte del evento v1 que utiliza notificaciones. Contrato: docs/auditoria/contratos.md. */
export type Evento = {
  readonly eventId: string;
  readonly incidentId: string;
} & (
  | { readonly action: 'incident.created' | 'incident.priority_changed' | 'incident.images_added' }
  | {
      readonly action: 'incident.status_changed';
      readonly changes: { readonly status: Cambio<string> };
    }
  | {
      readonly action: 'incident.assignment_changed';
      readonly changes: { readonly technicianId: Cambio<string | null> };
    }
);

export class ErrorEventoInvalido extends Error {}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const ESTADOS: readonly unknown[] = [
  'reported',
  'validated',
  'rejected',
  'assigned',
  'in_progress',
  'resolved',
  'reopened',
  'closed',
];

export function leerEvento(cuerpo: Buffer): Evento {
  let valor: unknown;
  try {
    valor = JSON.parse(cuerpo.toString('utf8'));
  } catch {
    throw new ErrorEventoInvalido('El cuerpo no es JSON.');
  }

  const evento = objeto(valor);
  if (evento.schemaVersion !== 1) throw new ErrorEventoInvalido('Versión no admitida.');
  const { eventId, incidentId, action } = evento;
  if (!esUuid(eventId) || !esUuid(incidentId)) {
    throw new ErrorEventoInvalido('Identificadores no válidos.');
  }

  switch (action) {
    case 'incident.created':
    case 'incident.priority_changed':
    case 'incident.images_added':
      return { eventId, incidentId, action };
    case 'incident.status_changed':
      return { eventId, incidentId, action, changes: { status: cambio(evento, 'status', esEstado) } };
    case 'incident.assignment_changed':
      return {
        eventId,
        incidentId,
        action,
        changes: { technicianId: cambio(evento, 'technicianId', esUuidONulo) },
      };
    default:
      throw new ErrorEventoInvalido('Acción desconocida.');
  }
}

function cambio<T>(
  evento: Record<string, unknown>,
  campo: string,
  esValido: (valor: unknown) => valor is T,
): Cambio<T> {
  const { before, after } = objeto(objeto(evento.changes)[campo]);
  if (!esValido(before) || !esValido(after)) {
    throw new ErrorEventoInvalido(`Cambio no válido: ${campo}.`);
  }
  return { before, after };
}

function objeto(valor: unknown): Record<string, unknown> {
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor)) {
    throw new ErrorEventoInvalido('Estructura no válida.');
  }
  return valor as Record<string, unknown>;
}

function esUuid(valor: unknown): valor is string {
  return typeof valor === 'string' && UUID.test(valor);
}

function esUuidONulo(valor: unknown): valor is string | null {
  return valor === null || esUuid(valor);
}

function esEstado(valor: unknown): valor is string {
  return ESTADOS.includes(valor);
}
