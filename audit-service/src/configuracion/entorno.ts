export interface ConfiguracionEntorno {
  readonly puerto: number;
  readonly modo: 'development' | 'test' | 'production';
  readonly databaseUrl: string;
  readonly consumo: ConfiguracionConsumo;
}

export interface ConfiguracionConsumo { readonly habilitado: boolean; readonly url: string }

export function configurarConsumo(entorno: Readonly<Record<string, string | undefined>>): ConfiguracionConsumo {
  const activacion = entorno.AUDIT_CONSUMER_ENABLED ?? 'false';
  if (activacion !== 'true' && activacion !== 'false') throw new ErrorConfiguracion('AUDIT_CONSUMER_ENABLED debe ser true o false.');
  if (activacion === 'false') return { habilitado: false, url: '' };
  try {
    const valor = entorno.AUDIT_RABBITMQ_URL;
    if (!valor || valor.trim() !== valor) throw new Error();
    const url = new URL(valor);
    if (!['amqp:', 'amqps:'].includes(url.protocol) || !url.hostname || url.hash) throw new Error();
    url.searchParams.set('heartbeat', '10');
    return { habilitado: true, url: url.toString() };
  } catch { throw new ErrorConfiguracion('AUDIT_RABBITMQ_URL debe ser una URL AMQP válida.'); }
}

export class ErrorConfiguracion extends Error {}

export function validarEntorno(
  entorno: Readonly<Record<string, string | undefined>>,
): ConfiguracionEntorno {
  const valorPuerto = entorno.PORT ?? '3001';
  const puerto = Number(valorPuerto);
  if (
    !/^\d+$/.test(valorPuerto) ||
    !Number.isInteger(puerto) ||
    puerto < 1 ||
    puerto > 65535
  ) {
    throw new ErrorConfiguracion('PORT debe ser un entero entre 1 y 65535.');
  }

  const modo = entorno.NODE_ENV ?? 'development';
  if (modo !== 'development' && modo !== 'test' && modo !== 'production') {
    throw new ErrorConfiguracion(
      'NODE_ENV debe ser development, test o production.',
    );
  }

  const databaseUrl = entorno.AUDIT_DATABASE_URL;
  try {
    if (!databaseUrl || databaseUrl.trim() !== databaseUrl) throw new Error();
    const url = new URL(databaseUrl);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname || !url.username || !url.password ||
      url.pathname.length < 2 || url.hash
    ) throw new Error();
  } catch {
    throw new ErrorConfiguracion(
      'AUDIT_DATABASE_URL debe ser una URL PostgreSQL con host, usuario, contraseña y base.',
    );
  }

  return Object.freeze({ puerto, modo, databaseUrl, consumo: configurarConsumo(entorno) });
}
