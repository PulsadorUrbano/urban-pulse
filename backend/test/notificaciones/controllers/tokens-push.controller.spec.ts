import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DispositivosService } from '../../../src/dispositivos/services/dispositivos.service.js';
import { TOKEN_NOTIFICACIONES } from '../../../src/notificaciones/configuracion.js';
import { TokensPushController } from '../../../src/notificaciones/controllers/tokens-push.controller.js';

const SECRETO = Buffer.alloc(32, 1).toString('base64url');
const TOKEN = 'ExponentPushToken[movil]';

describe('TokensPushController', () => {
  const servicio = { eliminarInvalido: vi.fn() };
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      controllers: [TokensPushController],
      providers: [
        { provide: DispositivosService, useValue: servicio },
        { provide: TOKEN_NOTIFICACIONES, useValue: SECRETO },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = `http://127.0.0.1:${port}/internal/push-tokens`;
  });

  afterAll(() => app.close());

  beforeEach(() => servicio.eliminarInvalido.mockReset());

  function pedir(body: unknown, authorization = `Bearer ${SECRETO}`) {
    return fetch(url, {
      method: 'DELETE',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('elimina el token indicado', async () => {
    const respuesta = await pedir({ token: TOKEN });
    expect(respuesta.status).toBe(204);
    expect(servicio.eliminarInvalido).toHaveBeenCalledExactlyOnceWith(TOKEN);
  });

  it.each(['', 'Bearer otro'])(
    'rechaza la autorización %j sin borrar nada',
    async (authorization) => {
      const respuesta = await pedir({ token: TOKEN }, authorization);
      expect(respuesta.status).toBe(401);
      expect(servicio.eliminarInvalido).not.toHaveBeenCalled();
    },
  );

  it.each([{}, { token: 'otro' }, { token: TOKEN, userId: 'ajeno' }])(
    'rechaza el cuerpo %j sin borrar nada',
    async (cuerpo) => {
      const respuesta = await pedir(cuerpo);
      expect(respuesta.status).toBe(400);
      expect(servicio.eliminarInvalido).not.toHaveBeenCalled();
    },
  );
});
