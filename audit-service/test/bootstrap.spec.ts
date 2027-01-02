import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bootstrap } from '../src/bootstrap.js';

const createApplication = vi.hoisted(() => vi.fn());

vi.mock('@nestjs/core', () => ({
  NestFactory: { create: createApplication },
}));

describe('Arranque de auditoría', () => {
  const validEnvironment = {
    AUDIT_DATABASE_URL: 'postgresql://audit:prueba@localhost:5433/audit_test',
  };
  const application = {
    enableShutdownHooks: vi.fn(),
    listen: vi.fn(),
    close: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    application.listen.mockResolvedValue(undefined);
    application.close.mockResolvedValue(undefined);
    createApplication.mockResolvedValue(application);
  });

  it('rechaza configuración inválida antes de crear la aplicación', async () => {
    await expect(bootstrap({ PORT: '0' })).rejects.toThrow('PORT');
    expect(createApplication).not.toHaveBeenCalled();
  });

  it('escucha en el puerto solicitado y habilita el cierre ordenado', async () => {
    await bootstrap({ ...validEnvironment, PORT: '4500', NODE_ENV: 'test' });
    expect(application.enableShutdownHooks).toHaveBeenCalledOnce();
    expect(application.listen).toHaveBeenCalledWith(4500, '0.0.0.0');
    expect(application.close).not.toHaveBeenCalled();
  });

  it('cierra los recursos si no puede abrir el puerto', async () => {
    const error = new Error('Puerto ocupado');
    application.listen.mockRejectedValueOnce(error);
    await expect(bootstrap(validEnvironment)).rejects.toBe(error);
    expect(application.close).toHaveBeenCalledOnce();
  });
});
