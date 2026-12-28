import { describe, expect, it } from 'vitest';
import {
  ErrorConfiguracion,
  validarEntorno as validar,
} from '../../src/configuracion/entorno.js';

const databaseUrl = 'postgresql://audit:prueba@localhost:5433/audit_test';
const validarEntorno = (entorno: Record<string, string | undefined>) =>
  validar({ AUDIT_DATABASE_URL: databaseUrl, ...entorno });

describe('Configuración del entorno', () => {
  it('utiliza los valores locales cuando no se especifican', () => {
    expect(validarEntorno({})).toEqual({ puerto: 3001, modo: 'development', databaseUrl, consumo: { habilitado: false, url: '' } });
  });

  it.each(['development', 'test', 'production'])(
    'acepta el modo %s y un puerto configurado',
    (modo) => {
      expect(validarEntorno({ PORT: '4500', NODE_ENV: modo })).toEqual({
        puerto: 4500,
        modo,
        databaseUrl,
        consumo: { habilitado: false, url: '' },
      });
    },
  );

  it.each(['1', '65535'])('acepta el puerto límite %s', (puerto) => {
    expect(validarEntorno({ PORT: puerto }).puerto).toBe(Number(puerto));
  });

  it.each(['', ' ', '0', '-1', '65536', '1.5', '1e3', '0x10', '3001abc', 'Infinity'])(
    'rechaza el puerto inválido %j',
    (puerto) => {
      expect(() => validarEntorno({ PORT: puerto })).toThrow(ErrorConfiguracion);
    },
  );

  it.each(['', ' staging ', 'Production', 'secreto-de-prueba'])(
    'rechaza el modo inválido sin revelar su valor %j',
    (modo) => {
      expect(() => validarEntorno({ NODE_ENV: modo })).toThrow(
        'NODE_ENV debe ser development, test o production.',
      );
    },
  );

  it('no incluye secretos ni el puerto recibido en el error', () => {
    expect(() => validarEntorno({ PORT: 'credencial-de-prueba' })).toThrow(
      'PORT debe ser un entero entre 1 y 65535.',
    );
  });

  it.each([undefined, '', ' ', 'https://audit:secreto@localhost/base',
    'postgresql://localhost/base', 'postgresql://audit:secreto@localhost/',
    'postgresql://audit:secreto@localhost/base#fragmento']) (
    'rechaza una URL de auditoría inválida sin mostrar sus credenciales: %j',
    (url) => {
      expect(() => validarEntorno({ AUDIT_DATABASE_URL: url })).toThrow(
        'AUDIT_DATABASE_URL debe ser una URL PostgreSQL con host, usuario, contraseña y base.',
      );
    },
  );

  it('no acepta DATABASE_URL del backend como sustituto de la base propia', () => {
    expect(() => validar({ DATABASE_URL: databaseUrl })).toThrow('AUDIT_DATABASE_URL');
  });
});
