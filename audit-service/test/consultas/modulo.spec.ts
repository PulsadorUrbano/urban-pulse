import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../src/app.module.js';
import { ConsultasController } from '../../src/consultas/consultas.controller.js';
import { ConsultasService } from '../../src/consultas/consultas.service.js';
describe('Activación independiente del módulo de consultas', () => {
  it.each([false, true])(
    'registra consultas solo habilitado=%s sin conectar bases',
    async (habilitado) => {
      const app = await NestFactory.createApplicationContext(
        AppModule.configurar(
          'postgresql://test:test@localhost:5432/aislada',
          { habilitado: false, url: '' },
          {
            habilitado,
            token: Buffer.alloc(32, 1).toString('base64url'),
            claveCursor: Buffer.alloc(32, 2),
          },
        ),
        { logger: false, abortOnError: false },
      );
      try {
        if (habilitado) {
          expect(app.get(ConsultasController)).toBeInstanceOf(
            ConsultasController,
          );
          expect(app.get(ConsultasService)).toBeInstanceOf(ConsultasService);
        } else expect(() => app.get(ConsultasController)).toThrow();
      } finally {
        await app.close();
      }
    },
  );
});
