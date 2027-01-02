import { ACTIONS } from '../contracts/audit-event.js';
import { exclusiveEnd, type StatisticsQuery } from './validation.js';
export interface ActivityGroup {
  action: string;
  inicio: Date;
  cantidad: bigint;
}
function periodStart(
  date: Date,
  granularityValue: StatisticsQuery['granularity'],
): Date {
  const startTime = new Date(date);
  startTime.setUTCHours(0, 0, 0, 0);
  if (granularityValue === 'week')
    startTime.setUTCDate(
      startTime.getUTCDate() - ((startTime.getUTCDay() + 6) % 7),
    );
  if (granularityValue === 'month') startTime.setUTCDate(1);
  return startTime;
}
function nextPeriod(
  date: Date,
  granularityValue: StatisticsQuery['granularity'],
): Date {
  const next = new Date(date);
  if (granularityValue === 'month') next.setUTCMonth(next.getUTCMonth() + 1);
  else
    next.setUTCDate(next.getUTCDate() + (granularityValue === 'week' ? 7 : 1));
  return next;
}
export function safeNumber(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('Conteo no representable');
  return Number(value);
}
export function buildStatistics(
  groups: readonly ActivityGroup[],
  query: StatisticsQuery,
) {
  const rangeStart = new Date(query.from + 'T00:00:00.000Z');
  const rangeEnd = exclusiveEnd(query.to);
  let total = 0n;
  const actions = new Map<string, bigint>(
    ACTIONS.map((actionValue) => [actionValue, 0n]),
  );
  const periods = new Map<number, bigint>();
  for (const group of groups) {
    const startTime = group.inicio.getTime();
    if (
      !actions.has(group.action) ||
      group.cantidad < 0n ||
      !Number.isFinite(startTime) ||
      periodStart(group.inicio, query.granularity).getTime() !== startTime ||
      startTime >= rangeEnd.getTime() ||
      nextPeriod(group.inicio, query.granularity) <= rangeStart
    )
      throw new Error('Agregado no válido');
    total += group.cantidad;
    actions.set(group.action, actions.get(group.action)! + group.cantidad);
    periods.set(startTime, (periods.get(startTime) ?? 0n) + group.cantidad);
  }
  const series: { start: string; end: string; count: number }[] = [];
  for (
    let startTime = periodStart(rangeStart, query.granularity);
    startTime < rangeEnd;
    startTime = nextPeriod(startTime, query.granularity)
  ) {
    const next = nextPeriod(startTime, query.granularity);
    series.push({
      start: new Date(
        Math.max(rangeStart.getTime(), startTime.getTime()),
      ).toISOString(),
      end: new Date(Math.min(rangeEnd.getTime(), next.getTime())).toISOString(),
      count: safeNumber(periods.get(startTime.getTime()) ?? 0n),
    });
  }
  return {
    total: safeNumber(total),
    byAction: ACTIONS.map((action) => ({
      action,
      count: safeNumber(actions.get(action)!),
    })),
    series,
    from: query.from,
    to: query.to,
    granularity: query.granularity,
    coverageStartedAt: null,
    consistency: 'eventual' as const,
  };
}
