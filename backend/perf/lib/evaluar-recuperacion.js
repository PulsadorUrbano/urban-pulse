/**
 * @typedef {{ p95: number | undefined, tasaErrores: number | undefined }} MetricasFase
 */

/**
 * Evalúa si la fase de recuperación parte de una referencia normal válida,
 * respeta ambos SLO y recupera la latencia respecto a esa referencia.
 *
 * @param {MetricasFase} normal
 * @param {MetricasFase} recuperacion
 * @param {number} sloP95
 * @param {number} sloErrores
 */
export function evaluarRecuperacion(normal, recuperacion, sloP95, sloErrores) {
  const puedeComparar =
    Number.isFinite(normal.p95) &&
    normal.p95 > 0 &&
    Number.isFinite(recuperacion.p95);
  const normalCumpleSlo =
    Number.isFinite(normal.p95) &&
    normal.p95 < sloP95 &&
    Number.isFinite(normal.tasaErrores) &&
    normal.tasaErrores < sloErrores;
  const recuperacionCumpleSlo =
    Number.isFinite(recuperacion.p95) &&
    recuperacion.p95 < sloP95 &&
    Number.isFinite(recuperacion.tasaErrores) &&
    recuperacion.tasaErrores < sloErrores;
  const latenciaRecuperada =
    puedeComparar && recuperacion.p95 <= normal.p95 * 1.2;

  return {
    puedeComparar,
    normalCumpleSlo,
    recuperacionCumpleSlo,
    latenciaRecuperada,
    recuperada:
      normalCumpleSlo && recuperacionCumpleSlo && latenciaRecuperada,
  };
}
