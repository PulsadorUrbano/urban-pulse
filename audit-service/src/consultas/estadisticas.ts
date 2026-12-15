import {
  ACCIONES,
  limiteExclusivo,
  type ConsultaEstadisticas,
} from './validacion.js';
export interface GrupoActividad {
  action: string;
  inicio: Date;
  cantidad: bigint;
}
function inicioPeriodo(
  fecha: Date,
  granularidad: ConsultaEstadisticas['granularity'],
): Date {
  const inicio = new Date(fecha);
  inicio.setUTCHours(0, 0, 0, 0);
  if (granularidad === 'week')
    inicio.setUTCDate(inicio.getUTCDate() - ((inicio.getUTCDay() + 6) % 7));
  if (granularidad === 'month') inicio.setUTCDate(1);
  return inicio;
}
function siguientePeriodo(
  fecha: Date,
  granularidad: ConsultaEstadisticas['granularity'],
): Date {
  const siguiente = new Date(fecha);
  if (granularidad === 'month')
    siguiente.setUTCMonth(siguiente.getUTCMonth() + 1);
  else
    siguiente.setUTCDate(
      siguiente.getUTCDate() + (granularidad === 'week' ? 7 : 1),
    );
  return siguiente;
}
export function numeroSeguro(valor: bigint): number {
  if (valor < 0n || valor > BigInt(Number.MAX_SAFE_INTEGER))
    throw new Error('Conteo no representable');
  return Number(valor);
}
export function construirEstadisticas(
  grupos: readonly GrupoActividad[],
  consulta: ConsultaEstadisticas,
) {
  const desde = new Date(consulta.from + 'T00:00:00.000Z');
  const hasta = limiteExclusivo(consulta.to);
  let total = 0n;
  const acciones = new Map<string, bigint>(
    ACCIONES.map((accion) => [accion, 0n]),
  );
  const periodos = new Map<number, bigint>();
  for (const grupo of grupos) {
    const inicio = grupo.inicio.getTime();
    if (
      !acciones.has(grupo.action) ||
      grupo.cantidad < 0n ||
      !Number.isFinite(inicio) ||
      inicioPeriodo(grupo.inicio, consulta.granularity).getTime() !== inicio ||
      inicio >= hasta.getTime() ||
      siguientePeriodo(grupo.inicio, consulta.granularity) <= desde
    )
      throw new Error('Agregado no válido');
    total += grupo.cantidad;
    acciones.set(grupo.action, acciones.get(grupo.action)! + grupo.cantidad);
    periodos.set(inicio, (periodos.get(inicio) ?? 0n) + grupo.cantidad);
  }
  const series: { start: string; end: string; count: number }[] = [];
  for (
    let inicio = inicioPeriodo(desde, consulta.granularity);
    inicio < hasta;
    inicio = siguientePeriodo(inicio, consulta.granularity)
  ) {
    const siguiente = siguientePeriodo(inicio, consulta.granularity);
    series.push({
      start: new Date(
        Math.max(desde.getTime(), inicio.getTime()),
      ).toISOString(),
      end: new Date(
        Math.min(hasta.getTime(), siguiente.getTime()),
      ).toISOString(),
      count: numeroSeguro(periodos.get(inicio.getTime()) ?? 0n),
    });
  }
  return {
    total: numeroSeguro(total),
    byAction: ACCIONES.map((action) => ({
      action,
      count: numeroSeguro(acciones.get(action)!),
    })),
    series,
    from: consulta.from,
    to: consulta.to,
    granularity: consulta.granularity,
    coverageStartedAt: null,
    consistency: 'eventual' as const,
  };
}
