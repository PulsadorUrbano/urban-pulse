import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { compare } from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEV_ADMIN_ID,
  DEV_CITIZEN_ID,
  DEV_CITIZEN_PASSWORD,
  DEV_AUDITOR_ID,
  DevSeedService,
} from '../../../src/dev-seed/dev-seed.service.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';

describe('DevSeedService', () => {
  let prisma: {
    user: {
      upsert: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
    };
  };
  let config: { get: ReturnType<typeof vi.fn> };
  let logSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    prisma = {
      user: { upsert: vi.fn().mockResolvedValue({}), findUnique: vi.fn() },
    };
    config = { get: vi.fn() };
    logSpy = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    warnSpy = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('detiene el arranque si falla el seed en DEV_MODE', async () => {
    vi.stubEnv('DEV_MODE', 'true');
    vi.stubEnv('NODE_ENV', 'development');
    config.get.mockImplementation((clave: string) =>
      clave === 'NODE_ENV' ? 'development' : undefined,
    );
    prisma.user.upsert.mockRejectedValue(new Error('sin conexión'));
    await expect(crearServicio().onModuleInit()).rejects.toThrow(
      'sin conexión',
    );
  });

  it.each([
    null,
    { isActive: false, citizen: {} },
    { isActive: true, citizen: null },
  ])('rechaza identidades inutilizables en DEV_MODE: %j', async (usuario) => {
    vi.stubEnv('DEV_MODE', 'true');
    vi.stubEnv('NODE_ENV', 'development');
    config.get.mockImplementation((clave: string) =>
      clave === 'NODE_ENV' ? 'development' : undefined,
    );
    prisma.user.findUnique.mockResolvedValue(usuario);
    await expect(crearServicio().onModuleInit()).rejects.toThrow(
      'usuarios de desarrollo',
    );
  });

  it('arranca en DEV_MODE si las identidades existen, están activas y el ciudadano tiene perfil', async () => {
    vi.stubEnv('DEV_MODE', 'true');
    vi.stubEnv('NODE_ENV', 'development');
    config.get.mockImplementation((clave: string) =>
      clave === 'NODE_ENV' ? 'development' : undefined,
    );
    prisma.user.findUnique.mockResolvedValue({
      isActive: true,
      citizen: { user_id: DEV_CITIZEN_ID },
    });
    await expect(crearServicio().onModuleInit()).resolves.toBeUndefined();
  });

  function crearServicio(): DevSeedService {
    return new DevSeedService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
    );
  }

  it('no crea usuarios fuera de NODE_ENV=development', async () => {
    config.get.mockReturnValue('production');

    await crearServicio().onModuleInit();

    expect(prisma.user.upsert).not.toHaveBeenCalled();
  });

  it('crea el admin y un ciudadano civic con contraseña hasheada en development', async () => {
    config.get.mockImplementation((clave: string) =>
      clave === 'NODE_ENV' ? 'development' : undefined,
    );

    await crearServicio().onModuleInit();

    expect(prisma.user.upsert).toHaveBeenCalledTimes(2);
    const [admin, ciudadano] = prisma.user.upsert.mock.calls.map(
      (call) => call[0],
    );
    expect(admin.where).toEqual({ id: DEV_ADMIN_ID });
    expect(admin.create.role).toBe('admin');
    expect(ciudadano.where).toEqual({ id: DEV_CITIZEN_ID });
    expect(ciudadano.create).toMatchObject({
      username: 'ciudadano',
      role: 'civic',
      citizen: { create: { phone: null } },
    });
    expect(ciudadano.create.password).not.toBe(DEV_CITIZEN_PASSWORD);
    expect(await compare(DEV_CITIZEN_PASSWORD, ciudadano.create.password)).toBe(
      true,
    );
  });

  it('registra un aviso y no lanza error si la base de datos falla', async () => {
    config.get.mockImplementation((clave: string) =>
      clave === 'NODE_ENV' ? 'development' : undefined,
    );
    prisma.user.upsert.mockRejectedValue(new Error('sin conexión'));

    await expect(crearServicio().onModuleInit()).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalled();
  });

  function configurarAuditor(
    modo = 'development',
    habilitado = 'true',
    password = 'clave-auditor-prueba',
  ) {
    const valores: Record<string, string> = {
      NODE_ENV: modo,
      DEV_AUDITOR_ENABLED: habilitado,
      DEV_AUDITOR_PASSWORD: password,
    };
    config.get.mockImplementation((clave: string) => valores[clave]);
  }

  it('crea auditor solo con activación y contraseña explícitas sin reactivar bajas', async () => {
    configurarAuditor();
    await crearServicio().onModuleInit();
    const consulta = prisma.user.upsert.mock.calls.find(
      ([datos]) => datos.where.id === DEV_AUDITOR_ID,
    )?.[0];
    expect(consulta.create).toMatchObject({
      role: 'auditor',
      username: 'auditor',
    });
    expect(consulta.create).not.toHaveProperty('citizen');
    expect(consulta.update).not.toHaveProperty('isActive');
    expect(
      await compare('clave-auditor-prueba', consulta.create.password),
    ).toBe(true);
  });

  it.each(['production', 'test'])(
    'ignora cuenta auditor en %s',
    async (modo) => {
      configurarAuditor(modo);
      await crearServicio().onModuleInit();
      expect(prisma.user.upsert).not.toHaveBeenCalled();
    },
  );

  it('no crea auditor desactivado', async () => {
    configurarAuditor('development', 'false');
    await crearServicio().onModuleInit();
    expect(prisma.user.upsert).toHaveBeenCalledTimes(2);
  });

  it.each(['', 'corta', ' '.repeat(12), 'x'.repeat(73)])(
    'rechaza contraseña de auditor no válida sin exponerla',
    async (password) => {
      configurarAuditor('development', 'true', password);
      await expect(crearServicio().onModuleInit()).rejects.toThrow(
        'DEV_AUDITOR_PASSWORD',
      );
      expect(prisma.user.upsert).not.toHaveBeenCalled();
    },
  );
});
