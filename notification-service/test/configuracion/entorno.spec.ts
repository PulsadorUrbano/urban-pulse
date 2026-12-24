import { describe, expect, it } from 'vitest';
import { ErrorConfiguracion, validarEntorno } from '../../src/configuracion/entorno.js';

const databaseUrl = 'postgresql://notifications:prueba@localhost:5435/notifications_test';

describe('Configuración del entorno', () => {
  it('usa el puerto 3003 por defecto', () => {
    expect(validarEntorno({ NOTIFICATIONS_DATABASE_URL: databaseUrl })).toEqual({
      puerto: 3003,
      databaseUrl,
    });
  });

  it('acepta un puerto propio', () => {
    expect(validarEntorno({ PORT: '4500', NOTIFICATIONS_DATABASE_URL: databaseUrl }).puerto).toBe(4500);
  });

  it.each(['', '0', '65536', '3003.5', '-1', 'abc'])('rechaza el puerto "%s"', (PORT) => {
    expect(() => validarEntorno({ PORT, NOTIFICATIONS_DATABASE_URL: databaseUrl })).toThrow('PORT');
  });

  it.each([
    undefined,
    '',
    'no-es-una-url',
    'mysql://usuario:clave@localhost/base',
    'postgresql://localhost/base',
    'postgresql://usuario:clave@localhost',
  ])('rechaza la base "%s"', (url) => {
    expect(() => validarEntorno({ NOTIFICATIONS_DATABASE_URL: url })).toThrow(ErrorConfiguracion);
  });

  it('no muestra la URL recibida en el error', () => {
    expect(() =>
      validarEntorno({ NOTIFICATIONS_DATABASE_URL: 'mysql://usuario:secreto@localhost/base' }),
    ).toThrow(/^(?!.*secreto)/);
  });
});
