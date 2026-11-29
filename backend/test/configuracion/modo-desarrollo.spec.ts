import { describe, expect, it } from 'vitest';
import { esModoDesarrollo } from '../../src/configuracion/modo-desarrollo.js';

describe('Configuración de DEV_MODE', () => {
  it.each([undefined, '', 'false'])('no activa el modo con %s', (DEV_MODE) => {
    expect(esModoDesarrollo({ DEV_MODE, NODE_ENV: 'production' })).toBe(false);
  });
  it('solo activa con true y development explícitos', () => {
    expect(
      esModoDesarrollo({ DEV_MODE: 'true', NODE_ENV: 'development' }),
    ).toBe(true);
  });
  it.each([undefined, 'production', 'test', 'staging'])(
    'rechaza activación en %s',
    (NODE_ENV) => {
      expect(() => esModoDesarrollo({ DEV_MODE: 'true', NODE_ENV })).toThrow(
        'NODE_ENV=development',
      );
    },
  );
  it.each(['1', 'TRUE', 'yes', ' false '])(
    'rechaza el valor ambiguo %s',
    (DEV_MODE) => {
      expect(() =>
        esModoDesarrollo({ DEV_MODE, NODE_ENV: 'development' }),
      ).toThrow('DEV_MODE');
    },
  );
});
