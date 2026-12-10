export const EXCHANGE_AUDITORIA = 'urbanpulse.audit';
export const COLA_AUDITORIA = 'urbanpulse.audit.events';
export const CLAVE_AUDITORIA = 'incident.event';
export const ESPERA_SONDEO_MS = 1000;
export const TIEMPO_CONEXION_MS = 5000;
export const TIEMPO_CONFIRMACION_MS = 5000;
export const TIEMPO_RESERVA_MS = 30000;

export function esperaPublicacion(
  intentos: number,
  aleatorio = Math.random(),
): number {
  const exponente = Math.min(6, Math.max(0, intentos - 1));
  return Math.min(
    60000,
    Math.round(1000 * 2 ** exponente * (1 + aleatorio * 0.2)),
  );
}

export function configurarPublicador(obtener: (clave: string) => unknown): {
  habilitado: boolean;
  url: string;
} {
  const activacion = obtener('AUDIT_PUBLISHER_ENABLED') ?? 'false';
  if (activacion !== 'true' && activacion !== 'false') {
    throw new Error('AUDIT_PUBLISHER_ENABLED debe ser true o false.');
  }
  if (activacion === 'false') return { habilitado: false, url: '' };
  const valor = obtener('AUDIT_RABBITMQ_URL');
  try {
    if (typeof valor !== 'string' || !valor || valor.trim() !== valor)
      throw new Error();
    const url = new URL(valor);
    if (
      !['amqp:', 'amqps:'].includes(url.protocol) ||
      !url.hostname ||
      url.hash
    )
      throw new Error();
    url.searchParams.set('heartbeat', '10');
    return { habilitado: true, url: url.toString() };
  } catch {
    throw new Error('AUDIT_RABBITMQ_URL debe ser una URL AMQP válida.');
  }
}

export type CodigoFalloPublicacion =
  | 'CONEXION'
  | 'SIN_DESTINO'
  | 'NACK'
  | 'CONFIRMACION_INCIERTA'
  | 'CERRADO'
  | 'OCUPADO'
  | 'EVENTO_INVALIDO';

export class ErrorPublicacion extends Error {
  constructor(readonly codigo: CodigoFalloPublicacion) {
    super(`Publicación de auditoría: ${codigo}`);
  }
}

export function codigoFallo(error: unknown): CodigoFalloPublicacion {
  return error instanceof ErrorPublicacion ? error.codigo : 'CONEXION';
}
