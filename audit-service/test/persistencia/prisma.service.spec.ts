import { describe, expect, it, vi } from 'vitest';

const dobles = vi.hoisted(() => ({
  opciones: vi.fn(),
  consulta: vi.fn(),
  desconectar: vi.fn(),
}));

vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class {
    constructor(opciones: unknown) { dobles.opciones(opciones); }
  },
}));
vi.mock('../../src/generated/prisma/client.js', () => ({
  PrismaClient: class {
    $queryRaw = dobles.consulta;
    $disconnect = dobles.desconectar;
  },
}));

import { PrismaService } from '../../src/persistencia/prisma.service.js';

describe('Conexión independiente de auditoría', () => {
  it('acota el pool, la conexión y las consultas', () => {
    new PrismaService('postgresql://audit:prueba@localhost/audit');
    expect(dobles.opciones).toHaveBeenLastCalledWith({
      connectionString: 'postgresql://audit:prueba@localhost/audit',
      max: 5,
      connectionTimeoutMillis: 1000,
      query_timeout: 1000,
      statement_timeout: 1000,
    });
  });

  it('propaga el fallo de la consulta de preparación', async () => {
    const error = new Error('Tabla no migrada');
    dobles.consulta.mockRejectedValueOnce(error);
    const prisma = new PrismaService('postgresql://audit:prueba@localhost/audit');
    await expect(prisma.comprobarDisponibilidad()).rejects.toBe(error);
  });

  it('desconecta al cerrar el módulo', async () => {
    const prisma = new PrismaService('postgresql://audit:prueba@localhost/audit');
    await prisma.beforeApplicationShutdown();
    expect(dobles.desconectar).toHaveBeenCalledOnce();
  });
});
