import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  Prisma,
  type EventoAuditoria as PersistedEvent,
} from '../generated/prisma/client.js';
import { PrismaService } from '../persistence/prisma.service.js';
import {
  PRISMA_ACTION,
  reconstructEvent,
} from '../consumer/services/event-store.service.js';
import { QUERY_CONFIG } from './internal-access.guard.js';
import type { QueryConfig } from './config.js';
import { AuditCursor } from './cursor.js';
import {
  exclusiveEnd,
  type ListQuery,
  type StatisticsQuery,
  type Filters,
} from './validation.js';
import { buildStatistics, type ActivityGroup } from './statistics.js';

export function buildWhere(filters: Filters): Prisma.EventoAuditoriaWhereInput {
  return {
    ...(filters.incidentId ? { incidentId: filters.incidentId } : {}),
    ...(filters.actorType ? { actorType: filters.actorType } : {}),
    ...(filters.actorId ? { actorId: filters.actorId } : {}),
    ...(filters.action ? { action: PRISMA_ACTION[filters.action] } : {}),
    ...(filters.from || filters.to
      ? {
          occurredAt: {
            ...(filters.from
              ? { gte: new Date(filters.from + 'T00:00:00.000Z') }
              : {}),
            ...(filters.to ? { lt: exclusiveEnd(filters.to) } : {}),
          },
        }
      : {}),
  };
}
function assertSafeVersion(row: PersistedEvent): void {
  if (
    row.incidentVersion < 1n ||
    row.incidentVersion > BigInt(Number.MAX_SAFE_INTEGER)
  )
    throw new Error('Versión no representable');
}
@Injectable()
export class QueriesService {
  private readonly cursor: AuditCursor;
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(QUERY_CONFIG) config: QueryConfig,
  ) {
    this.cursor = new AuditCursor(config.cursorKey);
  }
  async list(query: ListQuery) {
    const position = query.cursor
      ? this.cursor.read(query.cursor, query)
      : null;
    const rows = await this.prisma.eventoAuditoria.findMany({
      where: {
        ...buildWhere(query),
        ...(position
          ? {
              OR: [
                { occurredAt: { lt: new Date(position.occurredAt) } },
                {
                  occurredAt: new Date(position.occurredAt),
                  eventId: { lt: position.eventId },
                },
              ],
            }
          : {}),
      },
      orderBy: [{ occurredAt: 'desc' }, { eventId: 'desc' }],
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const items = page.map((row) => {
      assertSafeVersion(row);
      const event = reconstructEvent(row);
      return {
        eventId: event.eventId,
        incidentId: event.incidentId,
        incidentVersion: event.incidentVersion,
        action: event.action,
        actor: event.actor,
        occurredAt: event.occurredAt,
        receivedAt: row.receivedAt.toISOString(),
      };
    });
    const last = page.at(-1);
    return {
      items,
      limit: query.limit,
      nextCursor:
        rows.length > query.limit && last
          ? this.cursor.create(
              {
                occurredAt: last.occurredAt.toISOString(),
                eventId: last.eventId,
              },
              query,
            )
          : null,
      coverageStartedAt: null,
      consistency: 'eventual' as const,
    };
  }
  async detail(eventId: string) {
    const row = await this.prisma.eventoAuditoria.findUnique({
      where: { eventId },
    });
    if (!row) throw new NotFoundException();
    assertSafeVersion(row);
    return {
      ...reconstructEvent(row),
      receivedAt: row.receivedAt.toISOString(),
    };
  }
  async statistics(query: StatisticsQuery) {
    const conditions = [
      Prisma.sql`"occurred_at" >= ${new Date(query.from + 'T00:00:00.000Z')}`,
      Prisma.sql`"occurred_at" < ${exclusiveEnd(query.to)}`,
    ];
    if (query.incidentId)
      conditions.push(Prisma.sql`"incident_id" = ${query.incidentId}::uuid`);
    if (query.actorType)
      conditions.push(Prisma.sql`"actor_type"::text = ${query.actorType}`);
    if (query.actorId)
      conditions.push(Prisma.sql`"actor_id" = ${query.actorId}`);
    if (query.action)
      conditions.push(Prisma.sql`"action"::text = ${query.action}`);
    // Un SELECT: todos los contadores comparten la instantánea de sentencia de PostgreSQL.
    const groups = await this.prisma.$queryRaw<ActivityGroup[]>(Prisma.sql`
      SELECT "action"::text AS "action",
        date_trunc(${query.granularity}, "occurred_at" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS "inicio",
        count(*)::bigint AS "cantidad"
      FROM "audit_events" WHERE ${Prisma.join(conditions, ' AND ')}
      GROUP BY 1, 2 ORDER BY 2, 1`);
    return buildStatistics(groups, query);
  }
}
