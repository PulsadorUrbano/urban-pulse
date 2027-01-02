import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { HealthController } from '../../../src/health/controllers/health.controller.js';

describe('Salud del proceso de auditoría', () => {
  it('responde sin necesitar base de datos ni broker', () => {
    expect(new HealthController().getStatus()).toEqual({ status: 'ok' });
  });
});
