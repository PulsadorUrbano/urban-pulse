import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import { DispositivosService } from '../../../src/dispositivos/services/dispositivos.service.js';

const ANA = '11111111-1111-4111-8111-111111111111';
const LUIS = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'ExpoPushToken[movil]';

/** Doble en memoria con la clave única por token de la tabla. */
function crear() {
  const moviles = new Map<string, string>();
  const dispositivoPush = {
    upsert: vi.fn(
      async (args: {
        where: { token: string };
        create: { token: string; ciudadanoId: string };
        update: { ciudadanoId: string; fechaRegistro: Date };
      }) => {
        const { token } = args.where;
        const datos = moviles.has(token) ? args.update : args.create;
        moviles.set(token, datos.ciudadanoId);
      },
    ),
    deleteMany: vi.fn(
      async ({ where }: { where: { token: string; ciudadanoId?: string } }) => {
        const propietario = where.ciudadanoId ?? moviles.get(where.token);
        if (moviles.get(where.token) === propietario) {
          moviles.delete(where.token);
        }
      },
    ),
  };
  const prisma = { dispositivoPush } as unknown as PrismaService;
  return {
    moviles,
    dispositivoPush,
    servicio: new DispositivosService(prisma),
  };
}

describe('DispositivosService', () => {
  it('registra un móvil', async () => {
    const { moviles, servicio } = crear();
    await servicio.registrar(ANA, TOKEN);
    expect([...moviles]).toEqual([[TOKEN, ANA]]);
  });

  it('no duplica un registro repetido y actualiza su fecha', async () => {
    const { moviles, dispositivoPush, servicio } = crear();
    await servicio.registrar(ANA, TOKEN);
    await servicio.registrar(ANA, TOKEN);
    expect([...moviles]).toEqual([[TOKEN, ANA]]);
    expect(
      dispositivoPush.upsert.mock.lastCall?.[0].update.fechaRegistro,
    ).toBeInstanceOf(Date);
  });

  it('permite varios móviles por persona', async () => {
    const { moviles, servicio } = crear();
    await servicio.registrar(ANA, TOKEN);
    await servicio.registrar(ANA, 'ExpoPushToken[otro]');
    expect(moviles.size).toBe(2);
  });

  it('pasa el móvil a quien inicia sesión después', async () => {
    const { moviles, servicio } = crear();
    await servicio.registrar(ANA, TOKEN);
    await servicio.registrar(LUIS, TOKEN);
    expect([...moviles]).toEqual([[TOKEN, LUIS]]);
  });

  it('elimina el móvil propio y admite repetirlo', async () => {
    const { moviles, servicio } = crear();
    await servicio.registrar(ANA, TOKEN);
    await servicio.eliminar(ANA, TOKEN);
    await expect(servicio.eliminar(ANA, TOKEN)).resolves.toBeUndefined();
    expect(moviles.size).toBe(0);
  });

  it('no elimina el móvil de otra persona', async () => {
    const { moviles, servicio } = crear();
    await servicio.registrar(LUIS, TOKEN);
    await servicio.eliminar(ANA, TOKEN);
    expect([...moviles]).toEqual([[TOKEN, LUIS]]);
  });

  it('elimina un móvil inválido sin tocar los demás y admite repetirlo', async () => {
    const { moviles, servicio } = crear();
    await servicio.registrar(ANA, TOKEN);
    await servicio.registrar(ANA, 'ExpoPushToken[otro]');
    await servicio.eliminarInvalido(TOKEN);
    await expect(servicio.eliminarInvalido(TOKEN)).resolves.toBeUndefined();
    expect([...moviles]).toEqual([['ExpoPushToken[otro]', ANA]]);
  });
});
