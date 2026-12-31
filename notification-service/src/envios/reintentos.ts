const MINUTO_MS = 60_000;
/** Espera tras cada intento. El último no tiene: si falla, el aviso queda como fallido. */
const ESPERAS_MS = [1, 5, 30, 120, 360].map((minutos) => minutos * MINUTO_MS);
export const MAX_INTENTOS = ESPERAS_MS.length + 1;

/** Fecha del siguiente intento, o null si se han agotado. */
export function calcularSiguienteIntento(intento: number): Date | null {
  const espera = ESPERAS_MS[intento - 1];
  return espera === undefined ? null : new Date(Date.now() + espera);
}

/**
 * Únicos errores de un recibo que se arreglan esperando. Los demás, como unas credenciales
 * incorrectas o un mensaje demasiado grande, se repetirían igual.
 * https://docs.expo.dev/push-notifications/sending-notifications/#push-receipt-errors
 */
const RECIBOS_TEMPORALES: ReadonlySet<string | null> = new Set(['MessageRateExceeded']);

export function esReciboTemporal(codigo: string | null): boolean {
  return RECIBOS_TEMPORALES.has(codigo);
}
