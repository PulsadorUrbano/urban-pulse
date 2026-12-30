export interface ConfiguracionCorreo {
  readonly habilitado: boolean;
  readonly url: string;
  readonly remitente: string;
}

export interface ConfiguracionEntorno {
  readonly puerto: number;
  readonly correo: ConfiguracionCorreo;
  readonly databaseUrl: string;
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
  if (!databaseUrl || !esUrlPostgres(databaseUrl)) {
    throw new ErrorConfiguracion(
      'NOTIFICATIONS_DATABASE_URL debe ser una URL PostgreSQL con host, usuario, contraseña y base.',
    );
  }

  return { puerto, databaseUrl, correo: validarCorreo(entorno) };
}

function validarCorreo(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionCorreo {
  const habilitado = entorno.NOTIFICATIONS_EMAIL_ENABLED || 'false';
  if (habilitado !== 'true' && habilitado !== 'false') {
    throw new ErrorConfiguracion('NOTIFICATIONS_EMAIL_ENABLED debe ser true o false.');
  }

  const url = entorno.NOTIFICATIONS_SMTP_URL ?? '';
  const remitente = entorno.NOTIFICATIONS_EMAIL_FROM ?? '';
  if (habilitado === 'true') {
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

  return { habilitado: habilitado === 'true', url, remitente };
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

function esUrlPostgres(valor: string): boolean {
  if (!URL.canParse(valor)) return false;
  const url = new URL(valor);
  return (
    ['postgres:', 'postgresql:'].includes(url.protocol) &&
    url.hostname !== '' &&
    url.username !== '' &&
    url.password !== '' &&
    url.pathname.length > 1
  );
}
