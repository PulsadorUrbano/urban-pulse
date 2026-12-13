import { Inject, Injectable } from '@nestjs/common';
import type { AccionAuditoria, EventoAuditoria } from '../../generated/prisma/client.js';
import { PrismaService } from '../../persistencia/prisma.service.js';
import type { AccionEvento, EventoValidado } from '../validacion/validar-evento.js';

export const ACCION_PRISMA: Record<AccionEvento, AccionAuditoria> = {
  'incident.created': 'creacion',
  'incident.status_changed': 'cambio_estado',
  'incident.priority_changed': 'cambio_prioridad',
  'incident.assignment_changed': 'cambio_asignacion',
  'incident.images_added': 'imagenes_agregadas',
};

@Injectable()
export class PersistirEventoService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async insertar(evento: EventoValidado): Promise<EventoAuditoria> {
    // create solo termina después del commit implícito; no se envía ack aquí.
    // Todo fallo, incluido un resultado incierto, se propaga para conciliación.
    return this.prisma.eventoAuditoria.create({ data: {
      eventId: evento.eventId,
      schemaVersion: evento.schemaVersion,
      incidentId: evento.incidentId,
      incidentVersion: BigInt(evento.incidentVersion),
      action: ACCION_PRISMA[evento.action],
      actorType: evento.actor.type,
      actorId: evento.actor.id,
      actorRole: evento.actor.type === 'user' ? evento.actor.role : null,
      occurredAt: new Date(evento.occurredAt),
      correlationId: evento.correlationId,
      reasonText: evento.reason?.text ?? null,
      reasonTruncated: evento.reason?.truncated ?? false,
      changes: evento.changes,
    } });
  }
}
