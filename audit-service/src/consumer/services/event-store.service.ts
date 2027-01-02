import { Inject, Injectable } from '@nestjs/common';
import type {
  AccionAuditoria as PersistedAction,
  EventoAuditoria as PersistedEvent,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../persistence/prisma.service.js';
import type {
  EventAction,
  ValidatedEvent,
} from '../../contracts/audit-event.js';

export type PersistenceResult =
  'INSERTADO' | 'DUPLICADO' | 'CONFLICTO_EVENTO' | 'CONFLICTO_VERSION';

export function canonicalize(value: unknown): string {
  if (Array.isArray(value))
    return '[' + value.map(canonicalize).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    const object = value as Record<string, unknown>;
    return (
      '{' +
      Object.keys(object)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonicalize(object[key]))
        .join(',') +
      '}'
    );
  }
  const result = JSON.stringify(value);
  if (result === undefined)
    throw new Error('Contenido persistido no representable');
  return result;
}

export function reconstructEvent(row: PersistedEvent): Record<string, unknown> {
  const action = (Object.keys(PRISMA_ACTION) as EventAction[]).find(
    (key) => PRISMA_ACTION[key] === row.action,
  );
  if (!action) throw new Error('Acción persistida no reconocida');
  return {
    schemaVersion: row.schemaVersion,
    eventId: row.eventId,
    incidentId: row.incidentId,
    incidentVersion: Number(row.incidentVersion),
    action,
    actor:
      row.actorType === 'user'
        ? { type: 'user', id: row.actorId, role: row.actorRole }
        : { type: 'service', id: row.actorId },
    occurredAt: row.occurredAt.toISOString(),
    correlationId: row.correlationId,
    reason:
      row.reasonText === null
        ? null
        : { text: row.reasonText, truncated: row.reasonTruncated },
    changes: row.changes,
  };
}

export const PRISMA_ACTION: Record<EventAction, PersistedAction> = {
  'incident.created': 'creacion',
  'incident.status_changed': 'cambio_estado',
  'incident.priority_changed': 'cambio_prioridad',
  'incident.assignment_changed': 'cambio_asignacion',
  'incident.images_added': 'imagenes_agregadas',
};

@Injectable()
export class EventStoreService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async process(event: ValidatedEvent): Promise<PersistenceResult> {
    try {
      await this.insert(event);
      return 'INSERTADO';
    } catch (error: unknown) {
      // Solo la violación única permite conciliar. Conexión/commit inciertos se propagan.
      if (
        !error ||
        typeof error !== 'object' ||
        !('code' in error) ||
        error.code !== 'P2002'
      )
        throw error;
      const rows = await this.prisma.eventoAuditoria.findMany({
        where: {
          OR: [
            { eventId: event.eventId },
            {
              incidentId: event.incidentId,
              incidentVersion: BigInt(event.incidentVersion),
            },
          ],
        },
      });
      const sameIdentity = rows.find((row) => row.eventId === event.eventId);
      if (sameIdentity)
        return canonicalize(reconstructEvent(sameIdentity)) ===
          canonicalize(event)
          ? 'DUPLICADO'
          : 'CONFLICTO_EVENTO';
      if (
        rows.some(
          (row) =>
            row.incidentId === event.incidentId &&
            row.incidentVersion === BigInt(event.incidentVersion),
        )
      )
        return 'CONFLICTO_VERSION';
      // No asumir igualdad si no se pudo observar la fila que causó el conflicto.
      throw error;
    }
  }

  async insert(event: ValidatedEvent): Promise<PersistedEvent> {
    // create solo termina después del commit implícito; no se envía ack aquí.
    // Todo fallo, incluido un resultado incierto, se propaga para conciliación.
    return this.prisma.eventoAuditoria.create({
      data: {
        eventId: event.eventId,
        schemaVersion: event.schemaVersion,
        incidentId: event.incidentId,
        incidentVersion: BigInt(event.incidentVersion),
        action: PRISMA_ACTION[event.action],
        actorType: event.actor.type,
        actorId: event.actor.id,
        actorRole: event.actor.type === 'user' ? event.actor.role : null,
        occurredAt: new Date(event.occurredAt),
        correlationId: event.correlationId,
        reasonText: event.reason?.text ?? null,
        reasonTruncated: event.reason?.truncated ?? false,
        changes: event.changes,
      },
    });
  }
}
