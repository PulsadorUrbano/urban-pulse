import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import type { UsuarioIncidencias } from '../../incidents/types/usuario-incidencias.js';
import type {
  ActorAuditoria,
  CambioAuditable,
  EventoAuditoria,
} from '../types/evento-auditoria.js';

const MAXIMA_VERSION = 9007199254740991n;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ROLES = [
  'civic',
  'admin',
  'administrative',
  'department',
  'team',
  'technician',
  'analyst',
];

@Injectable()
export class OutboxAuditoriaService {
  async bloquear(
    tx: Prisma.TransactionClient,
    incidenciaId: string,
  ): Promise<void> {
    const filas = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Incident" WHERE "id" = ${incidenciaId}::uuid FOR UPDATE`;
    if (filas.length === 0)
      throw new NotFoundException('La incidencia no existe');
  }

  actorUsuario(usuario: UsuarioIncidencias): ActorAuditoria {
    const id = usuario.id.toLowerCase();
    if (!UUID.test(id) || !ROLES.includes(usuario.role)) {
      throw new Error('Identidad de auditoría inválida');
    }
    return { type: 'user', id, role: usuario.role };
  }

  async registrar(
    tx: Prisma.TransactionClient,
    incidenciaId: string,
    actor: ActorAuditoria,
    cambio: CambioAuditable,
    motivo: string | null = null,
  ): Promise<EventoAuditoria> {
    // El llamante ya ha bloqueado la fila o acaba de crearla en esta transacción.
    const incidencia = await tx.incident.update({
      where: { id: incidenciaId },
      data: { versionAuditoria: { increment: 1 } },
      select: { versionAuditoria: true },
    });
    if (
      incidencia.versionAuditoria < 1n ||
      incidencia.versionAuditoria > MAXIMA_VERSION
    ) {
      throw new Error('Versión de auditoría fuera de rango');
    }
    const texto = motivo?.trim() || null;
    const puntos = texto ? Array.from(texto) : [];
    const requiereMotivo = [
      'incident.status_changed',
      'incident.priority_changed',
    ].includes(cambio.action);
    if (requiereMotivo && !texto) throw new Error('El evento requiere motivo');
    if (
      actor.type === 'service' &&
      (actor.id !== 'backend.priority' ||
        cambio.action !== 'incident.priority_changed')
    ) {
      throw new Error('Servicio de auditoría incompatible con la acción');
    }
    if (actor.type === 'user') {
      const rolesPermitidos =
        cambio.action === 'incident.created' ||
        cambio.action === 'incident.images_added'
          ? ['civic']
          : cambio.action === 'incident.priority_changed'
            ? ['admin', 'administrative']
            : cambio.action === 'incident.assignment_changed'
              ? ['admin', 'administrative', 'department']
              : ['admin', 'administrative', 'department', 'team', 'technician'];
      if (!UUID.test(actor.id) || !rolesPermitidos.includes(actor.role))
        throw new Error('Actor incompatible con la acción');
    }
    const evento: EventoAuditoria = {
      schemaVersion: 1,
      eventId: randomUUID(),
      incidentId: incidenciaId,
      incidentVersion: Number(incidencia.versionAuditoria),
      action: cambio.action,
      actor:
        actor.type === 'user'
          ? { type: 'user', id: actor.id, role: actor.role }
          : { type: 'service', id: actor.id },
      occurredAt: new Date().toISOString(),
      correlationId: randomUUID(),
      reason:
        cambio.action === 'incident.created' ||
        cambio.action === 'incident.images_added' ||
        !texto
          ? null
          : {
              text: puntos.slice(0, 1000).join(''),
              truncated: puntos.length > 1000,
            },
      changes: cambio.changes,
    } as EventoAuditoria;
    // Validar el cuerpo JSON y acotarlo antes de confirmarlo junto al negocio.
    const cuerpo: unknown = JSON.parse(JSON.stringify(evento));
    if (
      !UUID.test(incidenciaId) ||
      Buffer.byteLength(JSON.stringify(cuerpo), 'utf8') > 65536
    ) {
      throw new Error('Cuerpo de auditoría inválido');
    }
    await tx.eventoOutboxAuditoria.create({
      data: {
        id: evento.eventId,
        incidenciaId,
        versionIncidencia: incidencia.versionAuditoria,
        evento: cuerpo as Prisma.InputJsonObject,
        fechaCreacion: new Date(evento.occurredAt),
      },
    });
    return evento;
  }
}
