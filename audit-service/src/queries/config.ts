export interface QueryConfig {
  enabled: boolean;
  token: string;
  cursorKey: Buffer;
}
function key(value: string | undefined): Buffer {
  if (
    !value ||
    !/^[A-Za-z0-9_-]{43}$/.test(value) ||
    Buffer.from(value, 'base64url').toString('base64url') !== value
  )
    throw new Error(
      'Las consultas requieren secretos independientes de 32 bytes base64url.',
    );
  return Buffer.from(value, 'base64url');
}
export function configureQueries(
  environment: Readonly<Record<string, string | undefined>>,
): QueryConfig {
  const active = environment.AUDIT_QUERY_ENABLED ?? 'false';
  if (!['true', 'false'].includes(active))
    throw new Error('AUDIT_QUERY_ENABLED debe ser true o false.');
  if (active === 'false')
    return { enabled: false, token: '', cursorKey: Buffer.alloc(0) };
  key(environment.AUDIT_INTERNAL_TOKEN);
  const cursorKey = key(environment.AUDIT_CURSOR_SECRET);
  if (environment.AUDIT_INTERNAL_TOKEN === environment.AUDIT_CURSOR_SECRET)
    throw new Error(
      'Los secretos de comunicación y cursor deben ser diferentes.',
    );
  return {
    enabled: true,
    token: environment.AUDIT_INTERNAL_TOKEN!,
    cursorKey,
  };
}
