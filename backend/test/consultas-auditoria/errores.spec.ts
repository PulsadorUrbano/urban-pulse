import { describe, it, expect, vi } from 'vitest';
import { UnauthorizedException, type ArgumentsHost } from '@nestjs/common';
import {
  ErroresAuditoriaFilter,
  cuerpoError,
} from '../../src/consultas-auditoria/errores.js';
describe('Errores de auditoría sin datos sensibles', () => {
  it.each([
    new Error('SELECT secreto token credenciales'),
    new UnauthorizedException('JWT privado'),
  ])('sanea fallo y genera correlación', (error) => {
    const json = vi.fn();
    const status = vi.fn().mockReturnValue({ json });
    const setHeader = vi.fn();
    const peticion = {};
    const contexto = {
      switchToHttp: () => ({
        getRequest: () => peticion,
        getResponse: () => ({ status, setHeader }),
      }),
    } as unknown as ArgumentsHost;
    new ErroresAuditoriaFilter().catch(error, contexto);
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    const esperado = error instanceof UnauthorizedException ? 401 : 503;
    expect(status).toHaveBeenCalledWith(esperado);
    expect(json.mock.calls[0][0]).toMatchObject({
      statusCode: esperado,
      code: esperado === 401 ? 'AUDIT_UNAUTHENTICATED' : 'AUDIT_UNAVAILABLE',
      correlationId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4/),
    });
    expect(JSON.stringify(json.mock.calls)).not.toMatch(
      /SELECT|credenciales|privado/,
    );
  });
  it('solo expone códigos estables acordados', () => {
    expect(cuerpoError(500, 'id')).toEqual(cuerpoError(503, 'id'));
    expect(cuerpoError(400, 'id').code).toBe('AUDIT_INVALID_QUERY');
    expect(cuerpoError(403, 'id').code).toBe('AUDIT_FORBIDDEN');
    expect(cuerpoError(404, 'id').code).toBe('AUDIT_EVENT_NOT_FOUND');
  });
});
