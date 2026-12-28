export interface ConfiguracionConsultas {
  habilitado: boolean;
  token: string;
  claveCursor: Buffer;
}
function clave(valor: string | undefined): Buffer {
  if (
    !valor ||
    !/^[A-Za-z0-9_-]{43}$/.test(valor) ||
    Buffer.from(valor, 'base64url').toString('base64url') !== valor
  )
    throw new Error(
      'Las consultas requieren secretos independientes de 32 bytes base64url.',
    );
  return Buffer.from(valor, 'base64url');
}
export function configurarConsultas(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionConsultas {
  const activo = entorno.AUDIT_QUERY_ENABLED ?? 'false';
  if (!['true', 'false'].includes(activo))
    throw new Error('AUDIT_QUERY_ENABLED debe ser true o false.');
  if (activo === 'false')
    return { habilitado: false, token: '', claveCursor: Buffer.alloc(0) };
  clave(entorno.AUDIT_INTERNAL_TOKEN);
  const claveCursor = clave(entorno.AUDIT_CURSOR_SECRET);
  if (entorno.AUDIT_INTERNAL_TOKEN === entorno.AUDIT_CURSOR_SECRET)
    throw new Error(
      'Los secretos de comunicación y cursor deben ser diferentes.',
    );
  return {
    habilitado: true,
    token: entorno.AUDIT_INTERNAL_TOKEN!,
    claveCursor,
  };
}
