import { secretoValido } from '../consultas-auditoria/configuracion.js';

export const TOKEN_NOTIFICACIONES = Symbol('tokenNotificaciones');

/** Devuelve null si no se ha configurado: la ruta interna queda cerrada. */
export function configurarTokenNotificaciones(
  entorno: Readonly<Record<string, string | undefined>>,
): string | null {
  const token = entorno.NOTIFICATIONS_INTERNAL_TOKEN;
  if (!token) return null;
  if (
    !secretoValido(token) ||
    token === entorno.JWT_SECRET ||
    token === entorno.AUDIT_INTERNAL_TOKEN
  ) {
    throw new Error(
      'NOTIFICATIONS_INTERNAL_TOKEN requiere un secreto independiente de 32 bytes base64url.',
    );
  }
  return token;
}
