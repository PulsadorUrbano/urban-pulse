import { BadRequestException } from '@nestjs/common';
import { ACTIONS, type EventAction } from '../contracts/audit-event.js';
export interface Filters {
  incidentId?: string;
  actorType?: 'user' | 'service';
  actorId?: string;
  action?: EventAction;
  from?: string;
  to?: string;
}
export interface ListQuery extends Filters {
  limit: number;
  cursor?: string;
}
export interface StatisticsQuery extends Filters {
  from: string;
  to: string;
  granularity: 'day' | 'week' | 'month';
}
const COMMON_FIELDS = [
  'incidentId',
  'actorType',
  'actorId',
  'action',
  'from',
  'to',
] as const;
export function assert(condition: unknown): asserts condition {
  if (!condition) throw new BadRequestException();
}
export function uuid(value: string, v4 = false): string {
  assert(
    (v4
      ? /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      : /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    ).test(value),
  );
  return value.toLowerCase();
}
export function date(value: string): string {
  assert(
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      value >= '0001-01-01' &&
      value <= '9999-12-31',
  );
  const day = new Date(value + 'T00:00:00.000Z');
  assert(
    Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value,
  );
  return value;
}
export function timestamp(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) ||
    value.startsWith('0000')
  )
    return false;
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString() === value;
}
export function exclusiveEnd(to: string): Date {
  return new Date(new Date(to + 'T00:00:00.000Z').getTime() + 86400000);
}
export function parameters(
  originalUrl: string,
  extras: readonly string[],
): URLSearchParams {
  const parameters = new URL(originalUrl, 'http://local').searchParams;
  const seen = new Set<string>();
  for (const [key, value] of parameters) {
    assert(
      [...COMMON_FIELDS, ...extras].includes(key) &&
        !seen.has(key) &&
        value.length > 0,
    );
    seen.add(key);
  }
  return parameters;
}
function common(p: URLSearchParams): Filters {
  const filters: Filters = {};
  if (p.has('incidentId')) filters.incidentId = uuid(p.get('incidentId')!);
  if (p.has('actorType')) {
    assert(['user', 'service'].includes(p.get('actorType')!));
    filters.actorType = p.get('actorType') as 'user' | 'service';
  }
  if (p.has('actorId')) {
    assert(filters.actorType);
    if (filters.actorType === 'user') filters.actorId = uuid(p.get('actorId')!);
    else {
      assert(p.get('actorId') === 'backend.priority');
      filters.actorId = 'backend.priority';
    }
  }
  if (p.has('action')) {
    assert(ACTIONS.some((actionValue) => actionValue === p.get('action')));
    filters.action = p.get('action') as EventAction;
  }
  if (p.has('from')) filters.from = date(p.get('from')!);
  if (p.has('to')) filters.to = date(p.get('to')!);
  assert(!filters.from || !filters.to || filters.from <= filters.to);
  return filters;
}
export function parseListQuery(url: string): ListQuery {
  const p = parameters(url, ['limit', 'cursor']);
  const result: ListQuery = { ...common(p), limit: 20 };
  if (p.has('limit')) {
    const value = p.get('limit')!;
    assert(/^[1-9]\d{0,2}$/.test(value) && Number(value) <= 100);
    result.limit = Number(value);
  }
  if (p.has('cursor')) {
    assert(p.get('cursor')!.length <= 4096);
    result.cursor = p.get('cursor')!;
  }
  return result;
}
export function statistics(url: string, now = new Date()): StatisticsQuery {
  const p = parameters(url, ['granularity']);
  const filters = common(p);
  assert(!!filters.from === !!filters.to);
  if (!filters.from) {
    const today = date(now.toISOString().slice(0, 10));
    filters.to = today;
    filters.from = new Date(
      new Date(today + 'T00:00:00.000Z').getTime() - 29 * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    date(filters.from);
  }
  const from = filters.from!;
  const to = filters.to!;
  assert(
    (new Date(to).getTime() - new Date(from).getTime()) / 86400000 + 1 <= 366,
  );
  const granularity = p.get('granularity') ?? 'day';
  assert(
    granularity === 'day' || granularity === 'week' || granularity === 'month',
  );
  return { ...filters, from, to, granularity };
}
export function detail(url: string, eventId: string): string {
  assert([...new URL(url, 'http://local').searchParams].length === 0);
  return uuid(eventId, true);
}
export function canonicalFilters(filters: Filters): string {
  return JSON.stringify(
    COMMON_FIELDS.map((key) => [key, filters[key] ?? null]),
  );
}
export function toParameters(
  query: Filters & { limit?: number; cursor?: string; granularity?: string },
): URLSearchParams {
  const p = new URLSearchParams();
  for (const key of [
    ...COMMON_FIELDS,
    'limit',
    'cursor',
    'granularity',
  ] as const)
    if (query[key] !== undefined) p.set(key, String(query[key]));
  return p;
}
