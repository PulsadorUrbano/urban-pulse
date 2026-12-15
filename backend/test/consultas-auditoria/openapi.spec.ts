import { describe, it, expect, afterEach, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ConsultasAuditoriaController } from '../../src/consultas-auditoria/controllers/consultas-auditoria.controller.js';
import { ClienteAuditoriaService } from '../../src/consultas-auditoria/cliente-auditoria.service.js';
import { IdentidadAuditoriaService } from '../../src/consultas-auditoria/acceso-auditoria.guard.js';
import { configurarSwaggerDesarrollo } from '../../src/configuracion/swagger-desarrollo.js';
afterEach(() => vi.unstubAllEnvs());
describe('OpenAPI de auditoría', () => {
  it('conserva Bearer en DEV_MODE y describe consultas y errores', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ConsultasAuditoriaController],
      providers: [
        { provide: JwtService, useValue: {} },
        { provide: ClienteAuditoriaService, useValue: {} },
        { provide: IdentidadAuditoriaService, useValue: {} },
      ],
    }).compile();
    const app = modulo.createNestApplication();
    try {
      const doc = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().addBearerAuth().build(),
      );
      vi.stubEnv('NODE_ENV', 'development');
      vi.stubEnv('DEV_MODE', 'true');
      configurarSwaggerDesarrollo(doc);
      for (const ruta of [
        '/audit/events',
        '/audit/events/{eventId}',
        '/audit/statistics',
      ]) {
        const operacion = doc.paths[ruta]!.get!;
        expect(operacion.security).toEqual([{ bearer: [] }]);
        for (const codigo of ['200', '400', '401', '403', '503'])
          expect(operacion.responses[codigo]).toBeDefined();
      }
      expect(
        doc.paths['/audit/events/{eventId}']!.get!.responses['404'],
      ).toBeDefined();
      expect(doc.paths['/audit/events']!.get!.parameters).toHaveLength(9);
      expect(doc.paths['/audit/statistics']!.get!.parameters).toHaveLength(8);
    } finally {
      await app.close();
    }
  });
});
