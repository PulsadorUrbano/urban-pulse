import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { AplicacionIncidenciasModule } from '../../src/aplicacion-incidencias.module.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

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

    const pruebas = await Test.createTestingModule({ imports: [modulo] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    const app = pruebas.createNestApplication();
    try {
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
    } finally {
      await app.close();
    }
  });
});
