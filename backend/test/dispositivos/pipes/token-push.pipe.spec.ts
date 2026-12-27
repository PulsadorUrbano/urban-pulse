import { BadRequestException } from '@nestjs/common';
import { TokenPushPipe } from '../../../src/dispositivos/pipes/token-push.pipe.js';

describe('TokenPushPipe', () => {
  const pipe = new TokenPushPipe();

  it.each(['ExponentPushToken[abc-DEF_123]', 'ExpoPushToken[abc]'])(
    'acepta %s',
    (token) => {
      expect(pipe.transform({ token })).toEqual({ token });
    },
  );

  it.each([
    ['cuerpo ausente', undefined],
    ['cuerpo nulo', null],
    ['texto', 'ExpoPushToken[abc]'],
    ['lista', ['ExpoPushToken[abc]']],
    ['objeto vacío', {}],
    ['campo desconocido', { token: 'ExpoPushToken[abc]', userId: 'otro' }],
    ['token no textual', { token: 1 }],
    ['token vacío', { token: '' }],
    ['formato incorrecto', { token: 'abc' }],
    ['token sin contenido', { token: 'ExpoPushToken[]' }],
    ['salto de línea final', { token: 'ExpoPushToken[abc]\n' }],
    ['token demasiado largo', { token: `ExpoPushToken[${'a'.repeat(255)}]` }],
  ])('rechaza %s', (_caso, valor) => {
    expect(() => pipe.transform(valor)).toThrow(BadRequestException);
  });

  it('no repite el token recibido en el mensaje de error', () => {
    expect(() => pipe.transform({ token: 'secreto' })).toThrow(
      /^(?!.*secreto).*$/,
    );
  });
});
