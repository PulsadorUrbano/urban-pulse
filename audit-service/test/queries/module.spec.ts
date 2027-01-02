import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../src/app.module.js';
import { QueriesController } from '../../src/queries/queries.controller.js';
import { QueriesService } from '../../src/queries/queries.service.js';
describe('Activación independiente del módulo de consultas', () => {
  it.each([false, true])(
    'registra consultas solo habilitado=%s sin conectar bases',
    async (enabled) => {
      const app = await NestFactory.createApplicationContext(
        AppModule.configure(
          'postgresql://test:test@localhost:5432/aislada',
          { enabled: false, url: '' },
          {
            enabled,
            token: Buffer.alloc(32, 1).toString('base64url'),
            cursorKey: Buffer.alloc(32, 2),
          },
        ),
        { logger: false, abortOnError: false },
      );
      try {
        if (enabled) {
          expect(app.get(QueriesController)).toBeInstanceOf(QueriesController);
          expect(app.get(QueriesService)).toBeInstanceOf(QueriesService);
        } else expect(() => app.get(QueriesController)).toThrow();
      } finally {
        await app.close();
      }
    },
  );
});
