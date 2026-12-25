import { describe, expect, it } from 'vitest';
import { configurarTokenNotificaciones } from '../../src/notificaciones/configuracion.js';

const token = Buffer.alloc(32, 1).toString('base64url');

describe('Token interno de notificaciones', () => {
  it.each([undefined, ''])('cierra la ruta si no se configura: %j', (valor) => {
    expect(
      configurarTokenNotificaciones({ NOTIFICATIONS_INTERNAL_TOKEN: valor }),
    ).toBeNull();
  });

  it('acepta un secreto independiente', () => {
    expect(
      configurarTokenNotificaciones({
        NOTIFICATIONS_INTERNAL_TOKEN: token,
        JWT_SECRET: 'otro',
      }),
    ).toBe(token);
  });

  it.each([
    { NOTIFICATIONS_INTERNAL_TOKEN: 'secreto-corto' },
    { NOTIFICATIONS_INTERNAL_TOKEN: token, JWT_SECRET: token },
    { NOTIFICATIONS_INTERNAL_TOKEN: token, AUDIT_INTERNAL_TOKEN: token },
  ])('rechaza un secreto débil o reutilizado sin mostrarlo', (entorno) => {
    let mensaje = '';
    try {
      configurarTokenNotificaciones(entorno);
    } catch (error) {
      mensaje = (error as Error).message;
    }
    expect(mensaje).toContain('NOTIFICATIONS_INTERNAL_TOKEN');
    expect(mensaje).not.toContain(entorno.NOTIFICATIONS_INTERNAL_TOKEN);
  });
});
