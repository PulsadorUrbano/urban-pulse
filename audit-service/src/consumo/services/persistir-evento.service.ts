import { Inject, Injectable } from '@nestjs/common';
import type { AccionAuditoria, EventoAuditoria } from '../../generated/prisma/client.js';
import { PrismaService } from '../../persistencia/prisma.service.js';
import type { AccionEvento, EventoValidado } from '../validacion/validar-evento.js';

export type ResultadoPersistencia = 'INSERTADO' | 'DUPLICADO' | 'CONFLICTO_EVENTO' | 'CONFLICTO_VERSION';

export function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return '[' + valor.map(canonico).join(',') + ']';
  if (valor !== null && typeof valor === 'object') {
    const objeto = valor as Record<string, unknown>;
    return '{' + Object.keys(objeto).sort().map(clave => JSON.stringify(clave) + ':' + canonico(objeto[clave])).join(',') + '}';
  }
  const resultado = JSON.stringify(valor);
  if (resultado === undefined) throw new Error('Contenido persistido no representable');
  return resultado;
}

export function reconstruirEvento(fila: EventoAuditoria): Record<string, unknown> {
  const action = (Object.keys(ACCION_PRISMA) as AccionEvento[]).find(clave => ACCION_PRISMA[clave] === fila.action);
  if (!action) throw new Error('Acción persistida no reconocida');
  return {
    schemaVersion: fila.schemaVersion, eventId: fila.eventId, incidentId: fila.incidentId,
    incidentVersion: Number(fila.incidentVersion), action,
    actor: fila.actorType === 'user' ? { type: 'user', id: fila.actorId, role: fila.actorRole } : { type: 'service', id: fila.actorId },
    occurredAt: fila.occurredAt.toISOString(), correlationId: fila.correlationId,
    reason: fila.reasonText === null ? null : { text: fila.reasonText, truncated: fila.reasonTruncated }, changes: fila.changes,
  };
}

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

  async procesar(evento: EventoValidado): Promise<ResultadoPersistencia> {
    try { await this.insertar(evento); return 'INSERTADO'; }
    catch (error: unknown) {
      // Solo la violación única permite conciliar. Conexión/commit inciertos se propagan.
      if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'P2002') throw error;
      const filas = await this.prisma.eventoAuditoria.findMany({ where: { OR: [
        { eventId: evento.eventId }, { incidentId: evento.incidentId, incidentVersion: BigInt(evento.incidentVersion) },
      ] } });
      const mismaIdentidad = filas.find(fila => fila.eventId === evento.eventId);
      if (mismaIdentidad) return canonico(reconstruirEvento(mismaIdentidad)) === canonico(evento) ? 'DUPLICADO' : 'CONFLICTO_EVENTO';
      if (filas.some(fila => fila.incidentId === evento.incidentId && fila.incidentVersion === BigInt(evento.incidentVersion))) return 'CONFLICTO_VERSION';
      // No asumir igualdad si no se pudo observar la fila que causó el conflicto.
      throw error;
    }
  }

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
