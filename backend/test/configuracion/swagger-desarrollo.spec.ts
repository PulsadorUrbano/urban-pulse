import type { OpenAPIObject } from '@nestjs/swagger';
import { configurarSwaggerDesarrollo } from '../../src/configuracion/swagger-desarrollo.js';

describe('Swagger en desarrollo', () => {
  afterEach(() => vi.unstubAllEnvs());
  function documento(): OpenAPIObject {
    const escritura = {
      'x-autenticacion-real': true,
      security: [{ bearer: [] }],
      responses: {},
    };
    return {
      openapi: '3.0.0',
      info: { title: 'API', version: '1' },
      paths: {
        '/incidents': {
          get: { security: [{ bearer: [] }], responses: {} },
          post: escritura,
        },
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
  it('conserva Authorize y Bearer para escrituras reales, con consultas libres en desarrollo', () => {
    vi.stubEnv('DEV_MODE', 'true');
    vi.stubEnv('NODE_ENV', 'development');
    const doc = documento();
    configurarSwaggerDesarrollo(doc);
    expect(doc.security).toEqual([]);
    expect(doc.paths['/incidents']?.get?.security).toEqual([]);
    expect(doc.components?.securitySchemes?.bearer).toBeDefined();
    expect(doc.paths['/incidents']?.post?.security).toEqual([{ bearer: [] }]);
    expect(doc.info.description).toContain('DEV_MODE');
  });
});
