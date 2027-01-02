export interface MetricsConfig {
  readonly enabled: boolean;
  readonly token: string;
}

export function configureMetrics(
  environment: Readonly<Record<string, string | undefined>>,
): MetricsConfig {
  const activation = environment.AUDIT_METRICS_ENABLED ?? 'false';
  if (!['true', 'false'].includes(activation))
    throw new Error('AUDIT_METRICS_ENABLED debe ser true o false.');
  if (activation === 'false') return { enabled: false, token: '' };
  const token = environment.AUDIT_METRICS_TOKEN ?? '';
  if (
    !/^[A-Za-z0-9_-]{43}$/.test(token) ||
    Buffer.from(token, 'base64url').length !== 32 ||
    Buffer.from(token, 'base64url').toString('base64url') !== token
  ) {
    throw new Error(
      'AUDIT_METRICS_TOKEN debe contener 32 bytes aleatorios en base64url.',
    );
  }
  if (
    [
      'JWT_SECRET',
      'AUDIT_INTERNAL_TOKEN',
      'AUDIT_CURSOR_SECRET',
      'NOTIFICATIONS_INTERNAL_TOKEN',
    ].some((key) => environment[key] === token)
  ) {
    throw new Error(
      'AUDIT_METRICS_TOKEN debe ser independiente de los otros secretos.',
    );
  }
  return { enabled: true, token };
}
