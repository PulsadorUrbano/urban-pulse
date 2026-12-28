import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type EventoAuditoria } from '../generated/prisma/client.js';
import { PrismaService } from '../persistencia/prisma.service.js';
import {
  ACCION_PRISMA,
  reconstruirEvento,
} from '../consumo/services/persistir-evento.service.js';
import { CONFIGURACION_CONSULTAS } from './acceso-interno.guard.js';
import type { ConfiguracionConsultas } from './configuracion.js';
import { CursorAuditoria } from './cursor.js';
import {
  limiteExclusivo,
  type ConsultaListado,
  type ConsultaEstadisticas,
  type Filtros,
} from './validacion.js';
import { construirEstadisticas, type GrupoActividad } from './estadisticas.js';

export function donde(filtros: Filtros): Prisma.EventoAuditoriaWhereInput {
  return {
    ...(filtros.incidentId ? { incidentId: filtros.incidentId } : {}),
    ...(filtros.actorType ? { actorType: filtros.actorType } : {}),
    ...(filtros.actorId ? { actorId: filtros.actorId } : {}),
    ...(filtros.action ? { action: ACCION_PRISMA[filtros.action] } : {}),
    ...(filtros.from || filtros.to
      ? {
          occurredAt: {
            ...(filtros.from
              ? { gte: new Date(filtros.from + 'T00:00:00.000Z') }
              : {}),
            ...(filtros.to ? { lt: limiteExclusivo(filtros.to) } : {}),
          },
        }
      : {}),
  };
}
function versionSegura(fila: EventoAuditoria): void {
  if (
    fila.incidentVersion < 1n ||
    fila.incidentVersion > BigInt(Number.MAX_SAFE_INTEGER)
  )
    throw new Error('Versión no representable');
}
@Injectable()
export class ConsultasService {
  private readonly cursor: CursorAuditoria;
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CONFIGURACION_CONSULTAS) configuracion: ConfiguracionConsultas,
  ) {
    this.cursor = new CursorAuditoria(configuracion.claveCursor);
  }
  async listar(consulta: ConsultaListado) {
    const posicion = consulta.cursor
      ? this.cursor.leer(consulta.cursor, consulta)
      : null;
    const filas = await this.prisma.eventoAuditoria.findMany({
      where: {
        ...donde(consulta),
        ...(posicion
          ? {
              OR: [
                { occurredAt: { lt: new Date(posicion.occurredAt) } },
                {
                  occurredAt: new Date(posicion.occurredAt),
                  eventId: { lt: posicion.eventId },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ occurredAt: 'desc' }, { eventId: 'desc' }],
      take: consulta.limit + 1,
    });
    const pagina = filas.slice(0, consulta.limit);
    const items = pagina.map((fila) => {
      versionSegura(fila);
      const evento = reconstruirEvento(fila);
      return {
        eventId: evento.eventId,
        incidentId: evento.incidentId,
        incidentVersion: evento.incidentVersion,
        action: evento.action,
        actor: evento.actor,
        occurredAt: evento.occurredAt,
        receivedAt: fila.receivedAt.toISOString(),
      };
    });
    const ultima = pagina.at(-1);
    return {
      items,
      limit: consulta.limit,
      nextCursor:
        filas.length > consulta.limit && ultima
          ? this.cursor.crear(
              {
                occurredAt: ultima.occurredAt.toISOString(),
                eventId: ultima.eventId,
              },
              consulta,
            )
          : null,
      coverageStartedAt: null,
      consistency: 'eventual' as const,
    };
  }
  async detalle(eventId: string) {
    const fila = await this.prisma.eventoAuditoria.findUnique({
      where: { eventId },
    });
    if (!fila) throw new NotFoundException();
    versionSegura(fila);
    return {
      ...reconstruirEvento(fila),
      receivedAt: fila.receivedAt.toISOString(),
    };
  }
  async estadisticas(consulta: ConsultaEstadisticas) {
    const condiciones = [
      Prisma.sql`"occurred_at" >= ${new Date(consulta.from + 'T00:00:00.000Z')}`,
      Prisma.sql`"occurred_at" < ${limiteExclusivo(consulta.to)}`,
    ];
    if (consulta.incidentId)
      condiciones.push(
        Prisma.sql`"incident_id" = ${consulta.incidentId}::uuid`,
      );
    if (consulta.actorType)
      condiciones.push(Prisma.sql`"actor_type"::text = ${consulta.actorType}`);
    if (consulta.actorId)
      condiciones.push(Prisma.sql`"actor_id" = ${consulta.actorId}`);
    if (consulta.action)
      condiciones.push(Prisma.sql`"action"::text = ${consulta.action}`);
    // Un SELECT: todos los contadores comparten la instantánea de sentencia de PostgreSQL.
    const grupos = await this.prisma.$queryRaw<GrupoActividad[]>(Prisma.sql`
      SELECT "action"::text AS "action",
        date_trunc(${consulta.granularity}, "occurred_at" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS "inicio",
        count(*)::bigint AS "cantidad"
      FROM "audit_events" WHERE ${Prisma.join(condiciones, ' AND ')}
      GROUP BY 1, 2 ORDER BY 2, 1`);
    return construirEstadisticas(grupos, consulta);
  }
}
