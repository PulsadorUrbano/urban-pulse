/** Evita snapshots automáticos de las rutas de auditoría y de las internas. */
export function ignorarTelemetriaAuditoria(peticion: unknown): boolean {
  if (peticion === null || typeof peticion !== 'object') return false;
  const url =
    'originalUrl' in peticion && typeof peticion.originalUrl === 'string'
      ? peticion.originalUrl
      : 'url' in peticion && typeof peticion.url === 'string'
        ? peticion.url
        : '';
  return /^\/(?:audit|internal)(?:\/|\?|$)/i.test(url);
}
