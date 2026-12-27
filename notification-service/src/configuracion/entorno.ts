export interface ConfiguracionConsumo {
  readonly habilitado: boolean;
  readonly url: string;
}

export interface ConfiguracionEntorno {
  readonly puerto: number;
  readonly databaseUrl: string;
  readonly consumo: ConfiguracionConsumo;
}

export class ErrorConfiguracion extends Error {}

export function validarEntorno(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionEntorno {
  const valorPuerto = entorno.PORT ?? '3003';
  const puerto = Number(valorPuerto);
  if (!/^\d+$/.test(valorPuerto) || puerto < 1 || puerto > 65535) {
    throw new ErrorConfiguracion('PORT debe ser un entero entre 1 y 65535.');
  }

  const databaseUrl = entorno.NOTIFICATIONS_DATABASE_URL;
  if (!databaseUrl || !esUrlCompleta(databaseUrl, ['postgres:', 'postgresql:'])) {
    throw new ErrorConfiguracion(
      'NOTIFICATIONS_DATABASE_URL debe ser una URL PostgreSQL con host, usuario, contraseña y base.',
    );
  }

  return { puerto, databaseUrl, consumo: validarConsumo(entorno) };
}

function validarConsumo(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionConsumo {
  const habilitado = entorno.NOTIFICATIONS_CONSUMER_ENABLED || 'false';
  if (habilitado !== 'true' && habilitado !== 'false') {
    throw new ErrorConfiguracion('NOTIFICATIONS_CONSUMER_ENABLED debe ser true o false.');
  }

  const url = entorno.NOTIFICATIONS_RABBITMQ_URL ?? '';
  if (habilitado === 'true' && !esUrlCompleta(url, ['amqp:', 'amqps:'])) {
    throw new ErrorConfiguracion(
      'NOTIFICATIONS_RABBITMQ_URL debe ser una URL AMQP con host, usuario, contraseña y vhost.',
    );
  }

  return { habilitado: habilitado === 'true', url };
}

function esUrlCompleta(valor: string, protocolos: readonly string[]): boolean {
  if (!URL.canParse(valor)) return false;
  const url = new URL(valor);
  return (
    protocolos.includes(url.protocol) &&
    url.hostname !== '' &&
    url.username !== '' &&
    url.password !== '' &&
    url.pathname.length > 1
  );
}
