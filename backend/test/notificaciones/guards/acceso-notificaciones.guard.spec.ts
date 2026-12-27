import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AccesoNotificacionesGuard } from '../../../src/notificaciones/guards/acceso-notificaciones.guard.js';

const token = Buffer.alloc(32, 1).toString('base64url');

function contexto(authorization?: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  } as unknown as ExecutionContext;
}

describe('Acceso interno de notificaciones', () => {
  it('admite el token configurado', () => {
    const guard = new AccesoNotificacionesGuard(token);
    expect(guard.canActivate(contexto(`Bearer ${token}`))).toBe(true);
  });

  it.each([undefined, '', token, 'Bearer otro', `Basic ${token}`])(
    'rechaza la cabecera %j',
    (cabecera) => {
      const guard = new AccesoNotificacionesGuard(token);
      expect(() => guard.canActivate(contexto(cabecera))).toThrow(
        UnauthorizedException,
      );
    },
  );

  it.each([undefined, 'Bearer null', 'Bearer ', `Bearer ${token}`])(
    'rechaza todo si no hay token configurado: %j',
    (cabecera) => {
      const guard = new AccesoNotificacionesGuard(null);
      expect(() => guard.canActivate(contexto(cabecera))).toThrow(
        UnauthorizedException,
      );
    },
  );
});
