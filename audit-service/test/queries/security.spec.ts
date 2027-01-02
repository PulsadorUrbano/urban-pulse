import { describe, it, expect } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import { InternalAccessGuard } from '../../src/queries/internal-access.guard.js';
import { configureQueries } from '../../src/queries/config.js';
const token = Buffer.alloc(32, 1).toString('base64url');
const config = configureQueries({
  AUDIT_QUERY_ENABLED: 'true',
  AUDIT_INTERNAL_TOKEN: token,
  AUDIT_CURSOR_SECRET: Buffer.alloc(32, 2).toString('base64url'),
});
function context(authorization: string | undefined, duplicada = false) {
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
      new InternalAccessGuard(config).canActivate(context('Bearer ' + token)),
    ).toBe(true));
  it.each([
    undefined,
    '',
    'Bearer falso',
    'Basic ' + token,
    'Bearer ' + Buffer.alloc(32, 3).toString('base64url'),
  ])('rechaza cabecera %s', (header) => {
    expect(() =>
      new InternalAccessGuard(config).canActivate(context(header)),
    ).toThrow();
  });
  it('rechaza cabecera repetida', () =>
    expect(() =>
      new InternalAccessGuard(config).canActivate(
        context('Bearer ' + token, true),
      ),
    ).toThrow());
  it('no requiere secretos desactivado', () =>
    expect(configureQueries({}).enabled).toBe(false));
  it('rechaza secretos idénticos o ausentes al activar', () => {
    expect(() => configureQueries({ AUDIT_QUERY_ENABLED: 'true' })).toThrow();
    expect(() =>
      configureQueries({
        AUDIT_QUERY_ENABLED: 'true',
        AUDIT_INTERNAL_TOKEN: token,
        AUDIT_CURSOR_SECRET: token,
      }),
    ).toThrow();
  });
});
