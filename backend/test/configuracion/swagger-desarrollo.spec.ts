import type { OpenAPIObject } from '@nestjs/swagger';
import { configurarSwaggerDesarrollo } from '../../src/configuracion/swagger-desarrollo.js';

describe('Swagger en desarrollo', () => {
  afterEach(() => vi.unstubAllEnvs());
  function documento(): OpenAPIObject {
    return {
      openapi: '3.0.0',
      info: { title: 'API', version: '1' },
      paths: {
        '/incidents': { get: { security: [{ bearer: [] }], responses: {} } },
      },
      security: [{ bearer: [] }],
      components: {
        securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } },
      },
    };
  }
  it('mantiene el requisito Bearer con modo desactivado', () => {
    vi.stubEnv('DEV_MODE', 'false');
    const original = documento();
    const copia = structuredClone(original);
    configurarSwaggerDesarrollo(original);
    expect(original).toEqual(copia);
  });
  it('elimina requisitos globales y de operación y explica el modo activo', () => {
    vi.stubEnv('DEV_MODE', 'true');
    vi.stubEnv('NODE_ENV', 'development');
    const doc = documento();
    configurarSwaggerDesarrollo(doc);
    expect(doc.security).toEqual([]);
    expect(doc.paths['/incidents']?.get?.security).toEqual([]);
    expect(doc.components?.securitySchemes).toBeUndefined();
    expect(doc.info.description).toContain('DEV_MODE');
  });
});
