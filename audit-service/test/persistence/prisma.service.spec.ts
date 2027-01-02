import { describe, expect, it, vi } from 'vitest';

const doubles = vi.hoisted(() => ({
  options: vi.fn(),
  query: vi.fn(),
  desconectar: vi.fn(),
}));

vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class {
    constructor(options: unknown) {
      doubles.options(options);
    }
  },
}));
vi.mock('../../src/generated/prisma/client.js', () => ({
  PrismaClient: class {
    $queryRaw = doubles.query;
    $disconnect = doubles.desconectar;
  },
}));

import { PrismaService } from '../../src/persistence/prisma.service.js';

describe('Conexión independiente de auditoría', () => {
  it('acota el pool, la conexión y las consultas', () => {
    new PrismaService('postgresql://audit:prueba@localhost/audit');
    expect(doubles.options).toHaveBeenLastCalledWith({
      connectionString: 'postgresql://audit:prueba@localhost/audit',
      max: 5,
      connectionTimeoutMillis: 1000,
      query_timeout: 1000,
      statement_timeout: 1000,
    });
  });

  it('propaga el fallo de la consulta de preparación', async () => {
    const error = new Error('Tabla no migrada');
    doubles.query.mockRejectedValueOnce(error);
    const prisma = new PrismaService(
      'postgresql://audit:prueba@localhost/audit',
    );
    await expect(prisma.checkAvailability()).rejects.toBe(error);
  });

  it('desconecta al cerrar el módulo', async () => {
    const prisma = new PrismaService(
      'postgresql://audit:prueba@localhost/audit',
    );
    await prisma.beforeApplicationShutdown();
    expect(doubles.desconectar).toHaveBeenCalledOnce();
  });
});
