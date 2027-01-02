import { describe, expect, it, vi } from 'vitest';
import type { EventoAuditoria } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/persistence/prisma.service.js';
import {
  canonicalize,
  EventStoreService,
} from '../../src/consumer/services/event-store.service.js';
import { GapDetectorService } from '../../src/consumer/services/gap-detector.service.js';
import { validateEvent } from '../../src/consumer/validation/validate-event.js';
import { eventFixture, IDS, propertiesFixture } from './event-fixtures.js';

function prepare() {
  const input = eventFixture();
  const event = validateEvent(
    Buffer.from(JSON.stringify(input)),
    propertiesFixture(input),
  );
  const row: EventoAuditoria = {
    schemaVersion: 1,
    eventId: event.eventId,
    incidentId: event.incidentId,
    incidentVersion: 1n,
    action: 'cambio_prioridad',
    actorType: 'user',
    actorId: IDS[2],
    actorRole: 'admin',
    occurredAt: new Date(event.occurredAt),
    receivedAt: new Date('2026-12-13T10:01:00Z'),
    correlationId: IDS[3],
    reasonText: 'Cambio confirmado',
    reasonTruncated: false,
    changes: { priority: { after: 'high', before: 'low' } },
  };
  const insert = vi.fn().mockRejectedValue({ code: 'P2002' });
  const read = vi.fn().mockResolvedValue([row]);
  const service = new EventStoreService({
    eventoAuditoria: { create: insert, findMany: read },
  } as unknown as PrismaService);
  return { event, row, insert, read, service };
}
describe('Conciliación de eventos', () => {
  it('reconoce igualdad semántica y conserva la fila original/receivedAt', async () => {
    const { event, row, service, read } = prepare();
    const original = structuredClone(row);
    await expect(service.process(event)).resolves.toBe('DUPLICADO');
    expect(row).toEqual(original);
    expect(read).toHaveBeenCalledOnce();
  });
  it('coordina duplicados concurrentes con la restricción, sin consultar antes', async () => {
    const { event, service, insert, read } = prepare();
    insert.mockResolvedValueOnce({});
    expect(
      await Promise.all([service.process(event), service.process(event)]),
    ).toEqual(['INSERTADO', 'DUPLICADO']);
    expect(insert).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledOnce();
  });
  it('distingue UUID alterado de otro UUID para la misma versión', async () => {
    const { event, service, row } = prepare();
    row.reasonText = 'Otro motivo';
    await expect(service.process(event)).resolves.toBe('CONFLICTO_EVENTO');
    row.eventId = IDS[3];
    await expect(service.process(event)).resolves.toBe('CONFLICTO_VERSION');
  });
  it('da prioridad al conflicto de identidad si hay dos filas colisionando', async () => {
    const { event, service, row, read } = prepare();
    read.mockResolvedValue([
      { ...row, eventId: IDS[3] },
      { ...row, incidentId: IDS[2] },
    ]);
    await expect(service.process(event)).resolves.toBe('CONFLICTO_EVENTO');
  });
  it('propaga lecturas fallidas o ausentes y errores distintos de unicidad', async () => {
    const { event, service, read, insert } = prepare();
    const error = new Error('no disponible');
    read.mockRejectedValueOnce(error);
    await expect(service.process(event)).rejects.toBe(error);
    read.mockResolvedValueOnce([]);
    await expect(service.process(event)).rejects.toMatchObject({
      code: 'P2002',
    });
    insert.mockRejectedValueOnce(error);
    read.mockClear();
    await expect(service.process(event)).rejects.toBe(error);
    expect(read).not.toHaveBeenCalled();
  });
  it('no altera el orden de arrays ni ignora tipos, motivo o identidad', () => {
    expect(canonicalize({ b: ['x', 'y'], a: 1 })).toBe(
      canonicalize({ a: 1, b: ['x', 'y'] }),
    );
    expect(canonicalize(['x', 'y'])).not.toBe(canonicalize(['y', 'x']));
    expect(canonicalize(1)).not.toBe(canonicalize('1'));
  });
  it('obtiene intervalos sin expandir cada versión ni suponer huecos posteriores', async () => {
    const getStatus = vi.fn().mockResolvedValue([
      { desde: 1n, hasta: 2n },
      { desde: 4n, hasta: 9007199254740990n },
    ]);
    const service = new GapDetectorService({
      $queryRaw: getStatus,
    } as unknown as PrismaService);
    await expect(service.detect(IDS[0])).resolves.toEqual([
      { desde: 1, hasta: 2 },
      { desde: 4, hasta: 9007199254740990 },
    ]);
    expect(getStatus.mock.calls[0][1]).toBe(IDS[0]);
    getStatus.mockResolvedValue([]);
    await expect(service.detect(IDS[0])).resolves.toEqual([]);
  });
});
