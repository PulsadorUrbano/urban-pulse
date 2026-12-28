export interface ConfiguracionConsultas {
  habilitado: boolean;
  token: string;
  url: string;
}
export function secretoValido(valor: string | undefined): valor is string {
  return (
    typeof valor === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(valor) &&
    Buffer.from(valor, 'base64url').toString('base64url') === valor
  );
}
export function configurarConsultas(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionConsultas {
  const activo = entorno.AUDIT_QUERY_ENABLED ?? 'false';
  if (!['true', 'false'].includes(activo))
    throw new Error('AUDIT_QUERY_ENABLED debe ser true o false.');
  if (activo === 'false') return { habilitado: false, token: '', url: '' };
  if (
    entorno.AUDIT_INTERNAL_ALLOW_HTTP !== undefined &&
    !['true', 'false'].includes(entorno.AUDIT_INTERNAL_ALLOW_HTTP)
  )
    throw new Error('AUDIT_INTERNAL_ALLOW_HTTP debe ser true o false.');
  if (
    !secretoValido(entorno.AUDIT_INTERNAL_TOKEN) ||
    entorno.AUDIT_INTERNAL_TOKEN === entorno.JWT_SECRET
  )
    throw new Error(
      'AUDIT_INTERNAL_TOKEN requiere un secreto independiente de 32 bytes base64url.',
    );
  try {
    const valor = entorno.AUDIT_SERVICE_URL;
    if (!valor || valor.trim() !== valor) throw new Error();
    const url = new URL(valor);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/'
    )
      throw new Error();
    if (
      url.protocol === 'http:' &&
      entorno.AUDIT_INTERNAL_ALLOW_HTTP !== 'true'
    )
      throw new Error();
    return {
      habilitado: true,
      token: entorno.AUDIT_INTERNAL_TOKEN,
      url: url.origin,
    };
  } catch {
    throw new Error(
      'AUDIT_SERVICE_URL debe ser un origen HTTPS; HTTP local requiere AUDIT_INTERNAL_ALLOW_HTTP=true.',
    );
  }
}
