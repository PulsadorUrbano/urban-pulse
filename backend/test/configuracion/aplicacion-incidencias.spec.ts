import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AplicacionIncidenciasModule } from '../../src/aplicacion-incidencias.module.js';
import { ContextoUrbanoService } from '../../src/incidents/services/contexto-urbano.service.js';
import { DestinatariosController } from '../../src/notificaciones/controllers/destinatarios.controller.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import { ObservabilidadService } from '../../src/observabilidad/observabilidad.service.js';
import { IdentidadAuditoriaService } from '../../src/consultas-auditoria/acceso-auditoria.guard.js';

vi.mock('@nestjs/observe', () => ({
  createObserveModule: () => ({
    ObserveModule: { forRoot: () => ({ module: class ObserveSimuladoModule {} }) },
  }),
}));

describe('Composición HTTP de incidencias', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    { modulo: AplicacionIncidenciasModule, publicaAutenticacion: false },
    { modulo: AppModule, publicaAutenticacion: true },
  ])('mantiene los contratos de la aplicación $modulo.name', async ({
    modulo,
    publicaAutenticacion,
  }) => {
    vi.stubEnv('JWT_SECRET', 'secreto-prueba');
    vi.stubEnv('JWT_EXPIRES_IN', '1h');
    vi.stubEnv('DEV_MODE', 'false');
    vi.stubEnv('AUDIT_QUERY_ENABLED', 'false');
    vi.stubEnv('AUDIT_PUBLISHER_ENABLED', 'false');
    vi.stubEnv('NOTIFICATIONS_INTERNAL_TOKEN', '');

    const pruebas = await Test.createTestingModule({ imports: [modulo] })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(IdentidadAuditoriaService)
      .useValue({ consultar: vi.fn() })
      .compile();
    const app = pruebas.createNestApplication();
    try {
      expect(pruebas.get(ObservabilidadService)).toBeInstanceOf(
        ObservabilidadService,
      );
      const documento = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );

      expect(documento.paths['/incidents']?.get?.security).toContainEqual({
        bearer: [],
      });
      expect(documento.paths['/incidents/map']?.get).toBeDefined();
      expect(documento.paths['/incidents']?.post).toBeDefined();
      expect(documento.paths['/incidents/assignment-options']?.get).toBeDefined();
      expect(documento.paths['/incidents/{id}']?.get).toBeDefined();
      expect(documento.paths['/incidents/{id}/context']?.get).toBeDefined();
      expect(pruebas.get(ContextoUrbanoService)).toBeInstanceOf(ContextoUrbanoService);
      expect(documento.paths['/incidents/{id}/assignments']?.get).toBeDefined();
      expect(documento.paths['/incidents/{id}/assignment']?.patch).toBeDefined();
      expect(documento.paths['/incidents/{id}/priority']?.patch).toBeDefined();
      expect(documento.paths['/incidents/{id}/status']?.patch).toBeDefined();
      expect(documento.paths['/incidents/{id}/images']?.post).toBeDefined();
      expect(documento.paths['/categories']?.get).toBeDefined();
      expect(documento.paths['/health']?.get).toBeDefined();

      const rutasAuth = Object.keys(documento.paths)
        .filter((ruta) => ruta.startsWith('/auth/'))
        .sort();
      expect(rutasAuth).toEqual(
        publicaAutenticacion ? ['/auth/login', '/auth/me', '/auth/register'] : [],
      );
      if (publicaAutenticacion) {
        expect(documento.paths['/audit/events']?.get).toBeDefined();
        expect(documento.paths['/audit/events/{eventId}']?.get).toBeDefined();
        expect(documento.paths['/audit/statistics']?.get).toBeDefined();
        expect(documento.paths['/devices/push-token']?.put).toBeDefined();
        expect(documento.paths['/devices/push-token']?.delete).toBeDefined();
        expect(pruebas.get(DestinatariosController)).toBeInstanceOf(DestinatariosController);
      } else {
        expect(Object.keys(documento.paths).some((ruta) => ruta.startsWith('/audit/'))).toBe(false);
        expect(documento.paths['/devices/push-token']).toBeUndefined();
        expect(() => pruebas.get(DestinatariosController)).toThrow();
      }
    } finally {
      await app.close();
    }
  });
});
