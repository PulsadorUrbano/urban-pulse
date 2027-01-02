import { describe, expect, it } from 'vitest';
import {
  ConfigurationError,
  validateEnvironment as validar,
} from '../../src/config/environment.js';

const databaseUrl = 'postgresql://audit:prueba@localhost:5433/audit_test';
const validateEnvironment = (environment: Record<string, string | undefined>) =>
  validar({ AUDIT_DATABASE_URL: databaseUrl, ...environment });

describe('Configuración del entorno', () => {
  it('utiliza los valores locales cuando no se especifican', () => {
    expect(validateEnvironment({})).toEqual({
      port: 3001,
      mode: 'development',
      databaseUrl,
      consumer: { enabled: false, url: '' },
    });
  });

  it.each(['development', 'test', 'production'])(
    'acepta el modo %s y un puerto configurado',
    (mode) => {
      expect(validateEnvironment({ PORT: '4500', NODE_ENV: mode })).toEqual({
        port: 4500,
        mode,
        databaseUrl,
        consumer: { enabled: false, url: '' },
      });
    },
  );

  it.each(['1', '65535'])('acepta el puerto límite %s', (port) => {
    expect(validateEnvironment({ PORT: port }).port).toBe(Number(port));
  });

  it.each([
    '',
    ' ',
    '0',
    '-1',
    '65536',
    '1.5',
    '1e3',
    '0x10',
    '3001abc',
    'Infinity',
  ])('rechaza el puerto inválido %j', (port) => {
    expect(() => validateEnvironment({ PORT: port })).toThrow(
      ConfigurationError,
    );
  });

  it.each(['', ' staging ', 'Production', 'secreto-de-prueba'])(
    'rechaza el modo inválido sin revelar su valor %j',
    (mode) => {
      expect(() => validateEnvironment({ NODE_ENV: mode })).toThrow(
        'NODE_ENV debe ser development, test o production.',
      );
    },
  );

  it('no incluye secretos ni el puerto recibido en el error', () => {
    expect(() => validateEnvironment({ PORT: 'credencial-de-prueba' })).toThrow(
      'PORT debe ser un entero entre 1 y 65535.',
    );
  });

  it.each([
    undefined,
    '',
    ' ',
    'https://audit:secreto@localhost/base',
    'postgresql://localhost/base',
    'postgresql://audit:secreto@localhost/',
    'postgresql://audit:secreto@localhost/base#fragmento',
  ])(
    'rechaza una URL de auditoría inválida sin mostrar sus credenciales: %j',
    (url) => {
      expect(() => validateEnvironment({ AUDIT_DATABASE_URL: url })).toThrow(
        'AUDIT_DATABASE_URL debe ser una URL PostgreSQL con host, usuario, contraseña y base.',
      );
    },
  );

  it('no acepta DATABASE_URL del backend como sustituto de la base propia', () => {
    expect(() => validar({ DATABASE_URL: databaseUrl })).toThrow(
      'AUDIT_DATABASE_URL',
    );
  });
});
