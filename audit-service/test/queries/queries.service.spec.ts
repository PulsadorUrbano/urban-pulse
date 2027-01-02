import { describe, it, expect, vi } from 'vitest';
import { QueriesService } from '../../src/queries/queries.service.js';
import { parseListQuery } from '../../src/queries/validation.js';
import type { PrismaService } from '../../src/persistence/prisma.service.js';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function row(eventId = id) {
  return {
    eventId,
    incidentId: id,
    incidentVersion: 1n,
    schemaVersion: 1,
    action: 'cambio_prioridad',
    actorType: 'service',
    actorId: 'backend.priority',
    actorRole: null,
    occurredAt: new Date('2026-12-13T12:00:00.000Z'),
    receivedAt: new Date('2026-12-13T12:01:00.000Z'),
    correlationId: id,
    reasonText: 'Motivo reservado',
    reasonTruncated: false,
    changes: { priority: { before: 'low', after: 'high' } },
  };
}
function prepare() {
  const prisma = {
    eventoAuditoria: { findMany: vi.fn(), findUnique: vi.fn() },
  };
  const service = new QueriesService(prisma as unknown as PrismaService, {
    enabled: true,
    token: '',
    cursorKey: Buffer.alloc(32, 1),
  });
  return { prisma, service };
}
describe('Consultas sobre historial inmutable', () => {
  it('consulta N+1, resume y produce clave estricta conservando intersección temporal', async () => {
    const { prisma, service } = prepare();
    prisma.eventoAuditoria.findMany.mockResolvedValue([
      row(),
      row('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
    ]);
    const first = await service.list(
      parseListQuery('/?limit=1&from=2026-12-01'),
    );
    expect(first.nextCursor).toBeTypeOf('string');
    expect(first.items[0]).not.toHaveProperty('reason');
    expect(first.items[0]).not.toHaveProperty('changes');
    expect(first.items[0].incidentVersion).toBe(1);
    expect(prisma.eventoAuditoria.findMany.mock.calls[0][0]).toMatchObject({
      take: 2,
      orderBy: [{ occurredAt: 'desc' }, { eventId: 'desc' }],
    });
    await service.list(
      parseListQuery('/?limit=5&from=2026-12-01&cursor=' + first.nextCursor),
    );
    expect(
      prisma.eventoAuditoria.findMany.mock.calls[1][0].where,
    ).toMatchObject({
      occurredAt: { gte: expect.any(Date) },
      OR: [
        { occurredAt: { lt: expect.any(Date) } },
        { occurredAt: expect.any(Date), eventId: { lt: id } },
      ],
    });
  });
  it('vacío no comprueba existencia y no inventa cobertura', async () => {
    const { prisma, service } = prepare();
    prisma.eventoAuditoria.findMany.mockResolvedValue([]);
    expect(await service.list(parseListQuery('/?incidentId=' + id))).toEqual({
      items: [],
      limit: 20,
      nextCursor: null,
      coverageStartedAt: null,
      consistency: 'eventual',
    });
    expect(prisma.eventoAuditoria.findUnique).not.toHaveBeenCalled();
  });
  it('reconstruye original con receivedAt sin entidades y da 404 solo al faltar', async () => {
    const { prisma, service } = prepare();
    prisma.eventoAuditoria.findUnique.mockResolvedValue(row());
    expect(await service.detail(id)).toMatchObject({
      incidentVersion: 1,
      actor: { type: 'service', id: 'backend.priority' },
      reason: { text: 'Motivo reservado', truncated: false },
      receivedAt: '2026-12-13T12:01:00.000Z',
    });
    prisma.eventoAuditoria.findUnique.mockResolvedValue(null);
    await expect(service.detail(id)).rejects.toMatchObject({ status: 404 });
  });
  it('no convierte error SQL o versión insegura en vacío', async () => {
    const { prisma, service } = prepare();
    prisma.eventoAuditoria.findMany.mockRejectedValue(new Error('fallo SQL'));
    await expect(service.list(parseListQuery('/'))).rejects.toThrow();
    prisma.eventoAuditoria.findUnique.mockResolvedValue({
      ...row(),
      incidentVersion: 9007199254740992n,
    });
    await expect(service.detail(id)).rejects.toThrow();
  });
});
