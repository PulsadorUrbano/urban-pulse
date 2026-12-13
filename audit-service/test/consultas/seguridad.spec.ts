import { describe, it, expect } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { AccesoInternoGuard } from '../../src/consultas/acceso-interno.guard.js';
import { configurarConsultas } from '../../src/consultas/configuracion.js';
const token = Buffer.alloc(32, 1).toString('base64url');
const config = configurarConsultas({
  AUDIT_QUERY_ENABLED: 'true',
  AUDIT_INTERNAL_TOKEN: token,
  AUDIT_CURSOR_SECRET: Buffer.alloc(32, 2).toString('base64url'),
});
function contexto(authorization: string | undefined, duplicada = false) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        headers: { authorization },
        rawHeaders: authorization
          ? [
              'Authorization',
              authorization,
              ...(duplicada ? ['authorization', authorization] : []),
            ]
          : [],
      }),
    }),
  } as unknown as ExecutionContext;
}
describe('Identidad del servicio y configuración', () => {
  it('acepta secreto válido', () =>
    expect(
      new AccesoInternoGuard(config).canActivate(contexto('Bearer ' + token)),
    ).toBe(true));
  it.each([
    undefined,
    '',
    'Bearer falso',
    'Basic ' + token,
    'Bearer ' + Buffer.alloc(32, 3).toString('base64url'),
  ])('rechaza cabecera %s', (cabecera) => {
    expect(() =>
      new AccesoInternoGuard(config).canActivate(contexto(cabecera)),
    ).toThrow();
  });
  it('rechaza cabecera repetida', () =>
    expect(() =>
      new AccesoInternoGuard(config).canActivate(
        contexto('Bearer ' + token, true),
      ),
    ).toThrow());
  it('no requiere secretos desactivado', () =>
    expect(configurarConsultas({}).habilitado).toBe(false));
  it('rechaza secretos idénticos o ausentes al activar', () => {
    expect(() =>
      configurarConsultas({ AUDIT_QUERY_ENABLED: 'true' }),
    ).toThrow();
    expect(() =>
      configurarConsultas({
        AUDIT_QUERY_ENABLED: 'true',
        AUDIT_INTERNAL_TOKEN: token,
        AUDIT_CURSOR_SECRET: token,
      }),
    ).toThrow();
  });
});
