import { describe, expect, it } from 'vitest';
import {
  ErrorConfiguracion,
  validarEntorno,
} from '../../src/configuracion/entorno.js';

describe('Configuración del entorno', () => {
  it('utiliza los valores locales cuando no se especifican', () => {
    expect(validarEntorno({})).toEqual({ puerto: 3001, modo: 'development' });
  });

  it.each(['development', 'test', 'production'])(
    'acepta el modo %s y un puerto configurado',
    (modo) => {
      expect(validarEntorno({ PORT: '4500', NODE_ENV: modo })).toEqual({
        puerto: 4500,
        modo,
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
});
