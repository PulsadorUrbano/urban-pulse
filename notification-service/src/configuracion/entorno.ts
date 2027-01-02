export interface ConfiguracionConsumo {
  readonly habilitado: boolean;
  readonly url: string;
}

export interface ConfiguracionCorreo {
  readonly habilitado: boolean;
  readonly url: string;
  readonly remitente: string;
}

export interface ConfiguracionPush {
  readonly habilitado: boolean;
}

/** Vacía si no se ha activado nada que necesite el backend. */
export interface ConfiguracionBackend {
  readonly url: string;
  readonly token: string;
}

export interface ConfiguracionEntorno {
  readonly puerto: number;
  readonly backend: ConfiguracionBackend;
  readonly push: ConfiguracionPush;
  readonly correo: ConfiguracionCorreo;
  readonly databaseUrl: string;
  readonly consumo: ConfiguracionConsumo;
}

export class ErrorConfiguracion extends Error {}

const DIRECCION = String.raw`[^\s<>@,;"]+@[^\s<>@,;"]+`;
const REMITENTE = new RegExp(String.raw`^(?:${DIRECCION}|[^<>@,;"\r\n]+ <${DIRECCION}>)$`);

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

  const consumo = validarConsumo(entorno);
  const correo = validarCorreo(entorno);
  const push = { habilitado: leerInterruptor(entorno, 'NOTIFICATIONS_PUSH_ENABLED') };
  const hayCanales = correo.habilitado || push.habilitado;
  if (consumo.habilitado && !hayCanales) {
    // Sin canales, los eventos se darían por procesados sin avisar a nadie.
    throw new ErrorConfiguracion(
      'NOTIFICATIONS_CONSUMER_ENABLED requiere activar NOTIFICATIONS_EMAIL_ENABLED o NOTIFICATIONS_PUSH_ENABLED.',
    );
  }

  return { puerto, databaseUrl, consumo, correo, push, backend: validarBackend(entorno, hayCanales) };
}

function leerInterruptor(
  entorno: Readonly<Record<string, string | undefined>>,
  nombre: string,
): boolean {
  const valor = entorno[nombre] || 'false';
  if (valor !== 'true' && valor !== 'false') {
    throw new ErrorConfiguracion(`${nombre} debe ser true o false.`);
  }
  return valor === 'true';
}

function validarBackend(
  entorno: Readonly<Record<string, string | undefined>>,
  necesario: boolean,
): ConfiguracionBackend {
  const url = entorno.NOTIFICATIONS_BACKEND_URL ?? '';
  const token = entorno.NOTIFICATIONS_INTERNAL_TOKEN ?? '';
  if (necesario) {
    if (!URL.canParse(url) || !['http:', 'https:'].includes(new URL(url).protocol)) {
      throw new ErrorConfiguracion('NOTIFICATIONS_BACKEND_URL debe ser una URL http o https.');
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new ErrorConfiguracion(
        'NOTIFICATIONS_INTERNAL_TOKEN debe ser el mismo secreto de 32 bytes base64url que usa el backend.',
      );
    }
  }
  return { url, token };
}

function validarCorreo(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionCorreo {
  const habilitado = leerInterruptor(entorno, 'NOTIFICATIONS_EMAIL_ENABLED');

  const url = entorno.NOTIFICATIONS_SMTP_URL ?? '';
  const remitente = entorno.NOTIFICATIONS_EMAIL_FROM ?? '';
  if (habilitado) {
    if (!esUrlSmtp(url)) {
      throw new ErrorConfiguracion(
        'NOTIFICATIONS_SMTP_URL debe ser una URL smtp o smtps con host y, si hay usuario, contraseña.',
      );
    }
    if (!REMITENTE.test(remitente)) {
      throw new ErrorConfiguracion(
        'NOTIFICATIONS_EMAIL_FROM debe ser una dirección o «Nombre <dirección>».',
      );
    }
  }

  return { habilitado, url, remitente };
}

function esUrlSmtp(valor: string): boolean {
  if (!URL.canParse(valor)) return false;
  const url = new URL(valor);
  return (
    ['smtp:', 'smtps:'].includes(url.protocol) &&
    url.hostname !== '' &&
    (url.username === '') === (url.password === '')
  );
}

function validarConsumo(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionConsumo {
  const habilitado = leerInterruptor(entorno, 'NOTIFICATIONS_CONSUMER_ENABLED');

  const url = entorno.NOTIFICATIONS_RABBITMQ_URL ?? '';
  if (habilitado && !esUrlCompleta(url, ['amqp:', 'amqps:'])) {
    throw new ErrorConfiguracion(
      'NOTIFICATIONS_RABBITMQ_URL debe ser una URL AMQP con host, usuario, contraseña y vhost.',
    );
  }

  return { habilitado, url };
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
