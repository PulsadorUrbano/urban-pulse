export interface ConfiguracionEntorno {
  readonly puerto: number;
  readonly databaseUrl: string;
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
  if (!databaseUrl || !esUrlPostgres(databaseUrl)) {
    throw new ErrorConfiguracion(
      'NOTIFICATIONS_DATABASE_URL debe ser una URL PostgreSQL con host, usuario, contraseña y base.',
    );
  }

  return { puerto, databaseUrl };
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
