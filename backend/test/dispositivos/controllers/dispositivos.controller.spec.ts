import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { DispositivosController } from '../../../src/dispositivos/controllers/dispositivos.controller.js';
import { DispositivosService } from '../../../src/dispositivos/services/dispositivos.service.js';
import { PrismaService } from '../../../src/prisma/prisma.service.js';

const ID = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'ExpoPushToken[movil]';

describe('DispositivosController', () => {
  const servicio = { registrar: vi.fn(), eliminar: vi.fn() };
  const findUnique = vi.fn();
  let app: INestApplication;
  let url: string;
  let jwt: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [
        JwtModule.register({
          global: true,
          secret: 'secreto-de-prueba-solo-para-unitarias',
          signOptions: { expiresIn: '1h' },
        }),
      ],
      controllers: [DispositivosController],
      providers: [
        { provide: DispositivosService, useValue: servicio },
        { provide: PrismaService, useValue: { user: { findUnique } } },
      ],
    }).compile();
    app = modulo.createNestApplication({ logger: false });
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    url = `http://127.0.0.1:${port}/devices/push-token`;
    jwt = await modulo.get(JwtService).signAsync({
      sub: ID,
      userId: ID,
      username: 'ana',
      role: 'civic',
    });
  });

  afterAll(() => app.close());

  beforeEach(() => {
    vi.resetAllMocks();
    findUnique.mockResolvedValue(usuario('civic'));
  });

  afterEach(() => vi.unstubAllEnvs());

  function usuario(role: string, isActive = true) {
    return {
      id: ID,
      role,
      isActive,
      citizen: role === 'civic' ? { user_id: ID } : null,
      departmentMembership: null,
      teamMemberships: [],
    };
  }

  function pedir(
    method: string,
    body: unknown = { token: TOKEN },
    auth = true,
  ) {
    return fetch(url, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(auth ? { authorization: `Bearer ${jwt}` } : {}),
      },
      body: JSON.stringify(body),
    });
  }

  describe.each([
    ['PUT', servicio.registrar],
    ['DELETE', servicio.eliminar],
  ])('%s /devices/push-token', (metodo, operacion) => {
    it('usa la identidad del JWT y responde 204', async () => {
      expect((await pedir(metodo)).status).toBe(204);
      expect(operacion).toHaveBeenCalledExactlyOnceWith(ID, TOKEN);
    });

    it('responde 401 sin sesión, también en modo desarrollo', async () => {
      vi.stubEnv('DEV_MODE', 'true');
      vi.stubEnv('NODE_ENV', 'development');
      expect((await pedir(metodo, undefined, false)).status).toBe(401);
      expect(operacion).not.toHaveBeenCalled();
    });

    it('responde 401 con la cuenta inactiva', async () => {
      findUnique.mockResolvedValue(usuario('civic', false));
      expect((await pedir(metodo)).status).toBe(401);
      expect(operacion).not.toHaveBeenCalled();
    });

    it('responde 403 si no es un ciudadano', async () => {
      findUnique.mockResolvedValue(usuario('technician'));
      expect((await pedir(metodo)).status).toBe(403);
      expect(operacion).not.toHaveBeenCalled();
    });

    it('responde 400 con un token inválido', async () => {
      expect((await pedir(metodo, { token: 'abc' })).status).toBe(400);
      expect(operacion).not.toHaveBeenCalled();
    });
  });
});
