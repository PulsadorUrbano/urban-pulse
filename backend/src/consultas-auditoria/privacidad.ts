/** Evita snapshots automáticos de URL, filtros y cursores de auditoría. */
export function ignorarTelemetriaAuditoria(peticion: unknown): boolean {
  if (peticion === null || typeof peticion !== 'object') return false;
  const url =
    'originalUrl' in peticion && typeof peticion.originalUrl === 'string'
      ? peticion.originalUrl
      : 'url' in peticion && typeof peticion.url === 'string'
        ? peticion.url
        : '';
  return /^\/audit(?:\/|\?|$)/i.test(url) || /^\/internal\/metrics(?:\/|\?|$)/i.test(url);
}
