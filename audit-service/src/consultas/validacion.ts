import { BadRequestException } from '@nestjs/common';
export const ACCIONES = [
  'incident.created',
  'incident.status_changed',
  'incident.priority_changed',
  'incident.assignment_changed',
  'incident.images_added',
] as const;
export type Accion = (typeof ACCIONES)[number];
export interface Filtros {
  incidentId?: string;
  actorType?: 'user' | 'service';
  actorId?: string;
  action?: Accion;
  from?: string;
  to?: string;
}
export interface ConsultaListado extends Filtros {
  limit: number;
  cursor?: string;
}
export interface ConsultaEstadisticas extends Filtros {
  from: string;
  to: string;
  granularity: 'day' | 'week' | 'month';
}
const COMUNES = [
  'incidentId',
  'actorType',
  'actorId',
  'action',
  'from',
  'to',
] as const;
export function exigir(condicion: unknown): asserts condicion {
  if (!condicion) throw new BadRequestException();
}
export function uuid(valor: string, v4 = false): string {
  exigir(
    (v4
      ? /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      : /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    ).test(valor),
  );
  return valor.toLowerCase();
}
export function fecha(valor: string): string {
  exigir(
    /^\d{4}-\d{2}-\d{2}$/.test(valor) &&
      valor >= '0001-01-01' &&
      valor <= '9999-12-31',
  );
  const dia = new Date(valor + 'T00:00:00.000Z');
  exigir(
    Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === valor,
  );
  return valor;
}
export function instante(valor: unknown): valor is string {
  if (
    typeof valor !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(valor) ||
    valor.startsWith('0000')
  )
    return false;
  const tiempo = new Date(valor);
  return Number.isFinite(tiempo.getTime()) && tiempo.toISOString() === valor;
}
export function limiteExclusivo(to: string): Date {
  return new Date(new Date(to + 'T00:00:00.000Z').getTime() + 86400000);
}
export function parametros(
  urlOriginal: string,
  extras: readonly string[],
): URLSearchParams {
  const parametros = new URL(urlOriginal, 'http://local').searchParams;
  const vistas = new Set<string>();
  for (const [clave, valor] of parametros) {
    exigir(
      [...COMUNES, ...extras].includes(clave) &&
        !vistas.has(clave) &&
        valor.length > 0,
    );
    vistas.add(clave);
  }
  return parametros;
}
function comunes(p: URLSearchParams): Filtros {
  const filtros: Filtros = {};
  if (p.has('incidentId')) filtros.incidentId = uuid(p.get('incidentId')!);
  if (p.has('actorType')) {
    exigir(['user', 'service'].includes(p.get('actorType')!));
    filtros.actorType = p.get('actorType') as 'user' | 'service';
  }
  if (p.has('actorId')) {
    exigir(filtros.actorType);
    if (filtros.actorType === 'user') filtros.actorId = uuid(p.get('actorId')!);
    else {
      exigir(p.get('actorId') === 'backend.priority');
      filtros.actorId = 'backend.priority';
    }
  }
  if (p.has('action')) {
    exigir(ACCIONES.some((accion) => accion === p.get('action')));
    filtros.action = p.get('action') as Accion;
  }
  if (p.has('from')) filtros.from = fecha(p.get('from')!);
  if (p.has('to')) filtros.to = fecha(p.get('to')!);
  exigir(!filtros.from || !filtros.to || filtros.from <= filtros.to);
  return filtros;
}
export function listado(url: string): ConsultaListado {
  const p = parametros(url, ['limit', 'cursor']);
  const resultado: ConsultaListado = { ...comunes(p), limit: 20 };
  if (p.has('limit')) {
    const valor = p.get('limit')!;
    exigir(/^[1-9]\d{0,2}$/.test(valor) && Number(valor) <= 100);
    resultado.limit = Number(valor);
  }
  if (p.has('cursor')) {
    exigir(p.get('cursor')!.length <= 4096);
    resultado.cursor = p.get('cursor')!;
  }
  return resultado;
}
export function estadisticas(
  url: string,
  ahora = new Date(),
): ConsultaEstadisticas {
  const p = parametros(url, ['granularity']);
  const filtros = comunes(p);
  exigir(!!filtros.from === !!filtros.to);
  if (!filtros.from) {
    const hoy = fecha(ahora.toISOString().slice(0, 10));
    filtros.to = hoy;
    filtros.from = new Date(
      new Date(hoy + 'T00:00:00.000Z').getTime() - 29 * 86400000,
    )
      .toISOString()
      .slice(0, 10);
    fecha(filtros.from);
  }
  const from = filtros.from!;
  const to = filtros.to!;
  exigir(
    (new Date(to).getTime() - new Date(from).getTime()) / 86400000 + 1 <= 366,
  );
  const granularity = p.get('granularity') ?? 'day';
  exigir(
    granularity === 'day' || granularity === 'week' || granularity === 'month',
  );
  return { ...filtros, from, to, granularity };
}
export function detalle(url: string, eventId: string): string {
  exigir([...new URL(url, 'http://local').searchParams].length === 0);
  return uuid(eventId, true);
}
export function filtrosCanonicos(filtros: Filtros): string {
  return JSON.stringify(
    COMUNES.map((clave) => [clave, filtros[clave] ?? null]),
  );
}
export function aParametros(
  consulta: Filtros & { limit?: number; cursor?: string; granularity?: string },
): URLSearchParams {
  const p = new URLSearchParams();
  for (const clave of [...COMUNES, 'limit', 'cursor', 'granularity'] as const)
    if (consulta[clave] !== undefined) p.set(clave, String(consulta[clave]));
  return p;
}
