import { beforeEach, describe, expect, it, vi } from 'vitest';
import { arrancar } from '../src/arranque.js';

const crearAplicacion = vi.hoisted(() => vi.fn());

vi.mock('@nestjs/core', () => ({
  NestFactory: { create: crearAplicacion },
}));

describe('Arranque de notificaciones', () => {
  const entornoValido = {
    NOTIFICATIONS_DATABASE_URL: 'postgresql://notifications:prueba@localhost:5435/notifications_test',
  };
  const aplicacion = {
    enableShutdownHooks: vi.fn(),
    listen: vi.fn(),
    close: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    aplicacion.listen.mockResolvedValue(undefined);
    aplicacion.close.mockResolvedValue(undefined);
    crearAplicacion.mockResolvedValue(aplicacion);
  });

  it('rechaza configuración inválida antes de crear la aplicación', async () => {
    await expect(arrancar({ PORT: '0' })).rejects.toThrow('PORT');
    expect(crearAplicacion).not.toHaveBeenCalled();
  });

  it('escucha en el puerto solicitado y habilita el cierre ordenado', async () => {
    await arrancar({ ...entornoValido, PORT: '4500' });
    expect(aplicacion.enableShutdownHooks).toHaveBeenCalledOnce();
    expect(aplicacion.listen).toHaveBeenCalledWith(4500, '0.0.0.0');
    expect(aplicacion.close).not.toHaveBeenCalled();
  });

  it('cierra los recursos si no puede abrir el puerto', async () => {
    const error = new Error('Puerto ocupado');
    aplicacion.listen.mockRejectedValueOnce(error);
    await expect(arrancar(entornoValido)).rejects.toBe(error);
    expect(aplicacion.close).toHaveBeenCalledOnce();
  });
});
