import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { SaludController } from '../../../src/salud/controllers/salud.controller.js';

describe('Salud del proceso de auditoría', () => {
  it('responde sin necesitar base de datos ni broker', () => {
    expect(new SaludController().consultar()).toEqual({ status: 'ok' });
  });
});
