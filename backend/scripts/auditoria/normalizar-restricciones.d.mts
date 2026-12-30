export interface RestriccionSql {
  conname: string;
  definicion: string;
}
export function normalizarRestricciones(
  restricciones: RestriccionSql[],
): RestriccionSql[];
