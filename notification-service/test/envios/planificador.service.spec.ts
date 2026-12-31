import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MockInstance } from 'vitest';
import { PlanificadorService } from '../../src/envios/planificador.service.js';
import type { CanalAviso } from '../../src/generated/prisma/client.js';

function preparar(canales: CanalAviso[]) {
  const enviarPendientes = vi.fn().mockResolvedValue(undefined);
  const revisar = vi.fn().mockResolvedValue(undefined);
  const planificador = new PlanificadorService({ enviarPendientes }, { revisar }, canales, 1, 1);
  return { planificador, enviarPendientes, revisar };
}

describe('Planificador de envíos', () => {
  let advertir: MockInstance;
  beforeEach(() => {
    advertir = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  it('no hace nada sin canales activos', async () => {
    const { planificador, enviarPendientes, revisar } = preparar([]);
    planificador.onApplicationBootstrap();
    await planificador.onModuleDestroy();
    expect(enviarPendientes).not.toHaveBeenCalled();
    expect(revisar).not.toHaveBeenCalled();
  });

  it('revisa los recibos solo con el push activo', async () => {
    const soloCorreo = preparar(['correo']);
    soloCorreo.planificador.onApplicationBootstrap();
    await soloCorreo.planificador.onModuleDestroy();
    expect(soloCorreo.enviarPendientes).toHaveBeenCalled();
    expect(soloCorreo.revisar).not.toHaveBeenCalled();

    const conPush = preparar(['push']);
    conPush.planificador.onApplicationBootstrap();
    await conPush.planificador.onModuleDestroy();
    expect(conPush.revisar).toHaveBeenCalled();
  });

  it('un canal bloqueado no detiene al otro', async () => {
    const { planificador, enviarPendientes } = preparar(['correo', 'push']);
    let desbloquear!: () => void;
    const correoBloqueado = new Promise<void>((resolver) => (desbloquear = resolver));
    enviarPendientes.mockImplementation((canal: CanalAviso) =>
      canal === 'correo' ? correoBloqueado : Promise.resolve(),
    );
    const llamadas = (canal: CanalAviso) =>
      enviarPendientes.mock.calls.filter(([valor]) => valor === canal).length;
    planificador.onApplicationBootstrap();
    await vi.waitFor(() => expect(llamadas('push')).toBeGreaterThan(2));
    expect(llamadas('correo')).toBe(1);
    desbloquear();
    await planificador.onModuleDestroy();
  });

  it('sigue intentándolo tras un fallo, avisa una vez y se detiene al cerrar', async () => {
    const { planificador, enviarPendientes } = preparar(['correo']);
    enviarPendientes.mockRejectedValue(new Error('postgresql://secreto'));
    planificador.onApplicationBootstrap();
    await vi.waitFor(() => expect(enviarPendientes.mock.calls.length).toBeGreaterThan(2));
    await planificador.onModuleDestroy();
    const llamadas = enviarPendientes.mock.calls.length;
    await new Promise((resolver) => setTimeout(resolver, 20));
    expect(enviarPendientes).toHaveBeenCalledTimes(llamadas);
    expect(advertir).toHaveBeenCalledOnce();
    expect(String(advertir.mock.calls)).not.toContain('secreto');
  });
});
