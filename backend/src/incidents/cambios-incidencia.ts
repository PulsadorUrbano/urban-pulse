import { ConflictException } from '@nestjs/common';
import type { OutboxAuditoriaService } from '../auditoria/services/outbox-auditoria.service.js';
import type { ActorAuditoria } from '../auditoria/types/evento-auditoria.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { IncidentModel } from '../generated/prisma/models.js';

// Cada función guarda el cambio, su historial y su evento dentro de la transacción recibida.
// Las comparten los cambios directos, la cascada a las hijas y la puesta al día al unir.

type Asignacion = Pick<
  IncidentModel,
  'departmentId' | 'teamId' | 'technicianId'
>;
export type SituacionIncidencia = Asignacion &
  Pick<IncidentModel, 'id' | 'status' | 'priority'>;

export interface ContextoCambio {
  tx: Prisma.TransactionClient;
  auditoria: OutboxAuditoriaService;
  actor: ActorAuditoria;
}

/**
 * Las hijas de una principal ya bloqueada. No hace falta bloquearlas: unir y separar
 * bloquean antes la principal, y una hija rechaza los cambios directos.
 */
export function buscarHijas(
  tx: Prisma.TransactionClient,
  principalId: string,
): Promise<SituacionIncidencia[]> {
  return tx.incident.findMany({
    where: { principalId },
    orderBy: { id: 'asc' },
    select: {
      id: true,
      status: true,
      priority: true,
      departmentId: true,
      teamId: true,
      technicianId: true,
    },
  });
}

/**
 * La versión que ve el personal municipal. Suma las uniones y separaciones de la incidencia
 * porque no generan evento, y subir `versionAuditoria` sin él dejaría huecos en la auditoría.
 */
export function calcularVersion({
  versionAuditoria,
  _count,
}: Pick<IncidentModel, 'versionAuditoria'> & {
  _count: { cambiosAgrupacion: number };
}): number {
  return Number(versionAuditoria) + _count.cambiosAgrupacion;
}

export function exigirSinPrincipal(incidencia: {
  principalId: string | null;
}): void {
  if (incidencia.principalId)
    throw new ConflictException(
      'La incidencia está agrupada y se gestiona desde su incidencia principal',
    );
}

export async function aplicarEstado(
  { tx, auditoria, actor }: ContextoCambio,
  actual: SituacionIncidencia,
  status: IncidentModel['status'],
  motivo: string,
): Promise<SituacionIncidencia> {
  await actualizar(tx, actual, { status });
  await tx.cambioEstado.create({
    data: {
      incidenciaId: actual.id,
      actorId: actor.id,
      nuevoEstado: status,
      motivo,
    },
  });
  await auditoria.registrar(
    tx,
    actual.id,
    actor,
    {
      action: 'incident.status_changed',
      changes: { status: { before: actual.status, after: status } },
    },
    motivo,
  );
  return { ...actual, status };
}

export async function aplicarPrioridad(
  { tx, auditoria, actor }: ContextoCambio,
  actual: SituacionIncidencia,
  priority: IncidentModel['priority'],
  motivo: string,
): Promise<SituacionIncidencia> {
  await actualizar(tx, actual, { priority });
  await tx.cambioPrioridad.create({
    data: {
      incidenciaId: actual.id,
      actorId: actor.type === 'user' ? actor.id : null,
      esManual: actor.type === 'user',
      nuevaPrioridad: priority,
      motivo,
    },
  });
  await auditoria.registrar(
    tx,
    actual.id,
    actor,
    {
      action: 'incident.priority_changed',
      changes: { priority: { before: actual.priority, after: priority } },
    },
    motivo,
  );
  return { ...actual, priority };
}

export async function aplicarAsignacion(
  { tx, auditoria, actor }: ContextoCambio,
  actual: SituacionIncidencia,
  { departmentId, teamId, technicianId }: Asignacion,
  comentarios: string | null,
): Promise<SituacionIncidencia> {
  const nueva = {
    departmentId,
    teamId,
    technicianId,
    status: 'assigned' as const,
  };
  await actualizar(tx, actual, nueva);
  await tx.cambioAsignacion.create({
    data: {
      incidenciaId: actual.id,
      actorId: actor.id,
      motivo: comentarios,
      departamentoAnteriorId: actual.departmentId,
      equipoAnteriorId: actual.teamId,
      tecnicoAnteriorId: actual.technicianId,
      departamentoNuevoId: departmentId,
      equipoNuevoId: teamId,
      tecnicoNuevoId: technicianId,
    },
  });
  if (actual.status !== 'assigned')
    await tx.cambioEstado.create({
      data: {
        incidenciaId: actual.id,
        actorId: actor.id,
        nuevoEstado: 'assigned',
        motivo: comentarios ?? 'Asignación de incidencia',
      },
    });
  await auditoria.registrar(
    tx,
    actual.id,
    actor,
    {
      action: 'incident.assignment_changed',
      changes: {
        departmentId: { before: actual.departmentId, after: departmentId },
        teamId: { before: actual.teamId, after: teamId },
        technicianId: { before: actual.technicianId, after: technicianId },
        ...(actual.status !== 'assigned'
          ? { status: { before: actual.status, after: 'assigned' as const } }
          : {}),
      },
    },
    comentarios,
  );
  return { ...actual, ...nueva };
}

async function actualizar(
  tx: Prisma.TransactionClient,
  { id, status, departmentId, teamId, technicianId }: SituacionIncidencia,
  data: Prisma.IncidentUncheckedUpdateManyInput,
): Promise<void> {
  const { count } = await tx.incident.updateMany({
    where: { id, status, departmentId, teamId, technicianId },
    data,
  });
  if (count !== 1)
    throw new ConflictException('La incidencia cambió durante la operación');
}
