import { describe, it, expect, vi, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import {
  AccesoAuditoriaGuard,
  type IdentidadAuditoriaService,
} from '../../src/consultas-auditoria/acceso-auditoria.guard.js';
import { configurarConsultas } from '../../src/consultas-auditoria/configuracion.js';
import { ClienteAuditoriaService } from '../../src/consultas-auditoria/cliente-auditoria.service.js';
import { ConsultasAuditoriaController } from '../../src/consultas-auditoria/controllers/consultas-auditoria.controller.js';
const token = Buffer.alloc(32, 1).toString('base64url');
const config = {
  AUDIT_QUERY_ENABLED: 'true',
  AUDIT_INTERNAL_TOKEN: token,
  AUDIT_SERVICE_URL: 'https://audit.test',
};
function contexto() {
  return {
    switchToHttp: () => ({
      getRequest: () => ({
        user: { userId: 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA', role: 'admin' },
      }),
    }),
  } as unknown as ExecutionContext;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('Seguridad de consultas públicas', () => {
  it.each(['admin', 'auditor'])('admite rol actual %s', async (role) => {
    const consultar = vi.fn().mockResolvedValue({ role, isActive: true });
    expect(
      await new AccesoAuditoriaGuard({
        consultar,
      } as unknown as IdentidadAuditoriaService).canActivate(contexto()),
    ).toBe(true);
    expect(consultar).toHaveBeenCalledWith(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
  });
  it.each([
    null,
    { role: 'admin', isActive: false },
    { role: 'civic', isActive: true },
    { role: 'analyst', isActive: true },
  ])('deniega identidad actual %j incluso en DEV_MODE', async (usuario) => {
    vi.stubEnv('DEV_MODE', 'true');
    vi.stubEnv('NODE_ENV', 'development');
    const guard = new AccesoAuditoriaGuard({
      consultar: vi.fn().mockResolvedValue(usuario),
    } as unknown as IdentidadAuditoriaService);
    await expect(guard.canActivate(contexto())).rejects.toMatchObject({
      status: usuario?.isActive ? 403 : 401,
    });
  });
  it('sanea fallo de identidad a 503', async () => {
    const guard = new AccesoAuditoriaGuard({
      consultar: vi.fn().mockRejectedValue(new Error('SQL privado')),
    } as unknown as IdentidadAuditoriaService);
    await expect(guard.canActivate(contexto())).rejects.toMatchObject({
      status: 503,
    });
  });
  it.each(['listar', 'detalle', 'estadisticas'] as const)(
    'marca autenticación real y Swagger para %s',
    (metodo) => {
      const handler = ConsultasAuditoriaController.prototype[metodo];
      expect(Reflect.getMetadata('autenticacionReal', handler)).toBe(true);
      expect(
        Reflect.getMetadata('swagger/apiExtension', handler),
      ).toMatchObject({ 'x-autenticacion-real': true });
    },
  );
  it.each([
    'http://audit.test',
    'https://user:pass@audit.test',
    'https://audit.test/ruta',
    'https://audit.test?q=1',
  ])('rechaza origen interno no permitido %s', (url) => {
    expect(() =>
      configurarConsultas({ ...config, AUDIT_SERVICE_URL: url }),
    ).toThrow();
  });
  it('permite HTTP solo explícito y no exige secreto desactivado', () => {
    expect(configurarConsultas({}).habilitado).toBe(false);
    expect(
      configurarConsultas({
        ...config,
        AUDIT_SERVICE_URL: 'http://audit.test',
        AUDIT_INTERNAL_ALLOW_HTTP: 'true',
      }).habilitado,
    ).toBe(true);
  });
  it.each([undefined, '', 'inventado', token + '='])(
    'rechaza secreto no canónico %s',
    (secreto) => {
      expect(() =>
        configurarConsultas({ ...config, AUDIT_INTERNAL_TOKEN: secreto }),
      ).toThrow();
    },
  );
  it.each([401, 403, 500, 503])(
    'rechazo interno %s se convierte en indisponibilidad pública',
    async (estado) => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            new Response('{"message":"secreto interno"}', { status: estado }),
          ),
      );
      const cliente = new ClienteAuditoriaService(new ConfigService(config));
      await expect(
        cliente.consultar('events', new URLSearchParams(), 'correlacion'),
      ).rejects.toMatchObject({ status: 503 });
    },
  );
  it('acota tamaño del cuerpo y tiempo sin seguir redirecciones', async () => {
    const peticion = vi
      .fn()
      .mockResolvedValue(new Response('x'.repeat(1024 * 1024 + 1)));
    vi.stubGlobal('fetch', peticion);
    await expect(
      new ClienteAuditoriaService(new ConfigService(config)).consultar(
        'events',
        new URLSearchParams(),
        'id',
      ),
    ).rejects.toMatchObject({ status: 503 });
    expect(peticion.mock.calls[0][1]).toMatchObject({
      redirect: 'error',
      signal: expect.any(AbortSignal),
    });
  });
});
