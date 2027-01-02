export interface EnvironmentConfig {
  readonly port: number;
  readonly mode: 'development' | 'test' | 'production';
  readonly databaseUrl: string;
  readonly consumer: ConsumerConfig;
}

export interface ConsumerConfig {
  readonly enabled: boolean;
  readonly url: string;
}

export function configureConsumer(
  environment: Readonly<Record<string, string | undefined>>,
): ConsumerConfig {
  const activation = environment.AUDIT_CONSUMER_ENABLED ?? 'false';
  if (activation !== 'true' && activation !== 'false')
    throw new ConfigurationError(
      'AUDIT_CONSUMER_ENABLED debe ser true o false.',
    );
  if (activation === 'false') return { enabled: false, url: '' };
  try {
    const value = environment.AUDIT_RABBITMQ_URL;
    if (!value || value.trim() !== value) throw new Error();
    const url = new URL(value);
    if (
      !['amqp:', 'amqps:'].includes(url.protocol) ||
      !url.hostname ||
      url.hash
    )
      throw new Error();
    url.searchParams.set('heartbeat', '10');
    return { enabled: true, url: url.toString() };
  } catch {
    throw new ConfigurationError(
      'AUDIT_RABBITMQ_URL debe ser una URL AMQP válida.',
    );
  }
}

export class ConfigurationError extends Error {}

export function validateEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
): EnvironmentConfig {
  const portValue = environment.PORT ?? '3001';
  const port = Number(portValue);
  if (
    !/^\d+$/.test(portValue) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new ConfigurationError('PORT debe ser un entero entre 1 y 65535.');
  }

  const mode = environment.NODE_ENV ?? 'development';
  if (mode !== 'development' && mode !== 'test' && mode !== 'production') {
    throw new ConfigurationError(
      'NODE_ENV debe ser development, test o production.',
    );
  }

  const databaseUrl = environment.AUDIT_DATABASE_URL;
  try {
    if (!databaseUrl || databaseUrl.trim() !== databaseUrl) throw new Error();
    const url = new URL(databaseUrl);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !url.password ||
      url.pathname.length < 2 ||
      url.hash
    )
      throw new Error();
  } catch {
    throw new ConfigurationError(
      'AUDIT_DATABASE_URL debe ser una URL PostgreSQL con host, usuario, contraseña y base.',
    );
  }

  return Object.freeze({
    port,
    mode,
    databaseUrl,
    consumer: configureConsumer(environment),
  });
}
