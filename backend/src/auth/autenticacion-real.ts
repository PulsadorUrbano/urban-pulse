import type { ExecutionContext } from '@nestjs/common';

export const AUTENTICACION_REAL = 'autenticacionReal';

export function requiereAutenticacionReal(contexto: ExecutionContext): boolean {
  const manejador = contexto.getHandler?.();
  return (
    !!manejador && Reflect.getMetadata(AUTENTICACION_REAL, manejador) === true
  );
}
