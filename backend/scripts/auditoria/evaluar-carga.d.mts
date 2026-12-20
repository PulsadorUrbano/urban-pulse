export interface MuestraCarga {
  confirmada?: boolean;
  confirmadaEnVentana?: boolean;
  disponibilidadMs?: number | null;
  error?: string | null;
  descartada?: boolean;
  erroresSondeo?: number;
}
export interface RutaCarga {
  p95: number | null;
  peticiones: number;
  errores: number;
}
export interface EntradaCarga {
  humo: boolean;
  programadas: number;
  muestras: MuestraCarga[];
  rutas: Record<string, RutaCarga>;
  pendientes: number;
  integridad: boolean;
  recursosEstables: boolean;
  lecturasCompletas: boolean;
}
export const RUTAS_CARGA: string[];
export function evaluarCarga(entrada: EntradaCarga): {
  dictamen: string;
  programadas: number;
  confirmadas: number;
  visibles: number;
  antesDe5s: number;
  proporcionAntesDe5s: number | null;
  errores: number;
  produccionCompleta: boolean;
  disponibilidad: boolean;
  consultas: boolean;
  lecturasCompletas: boolean;
  recursosEstables: boolean;
  integridad: boolean;
  pendientes: number;
};
