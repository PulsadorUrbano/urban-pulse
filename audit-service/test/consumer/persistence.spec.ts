import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../src/persistence/prisma.service.js';
import { EventStoreService } from '../../src/consumer/services/event-store.service.js';
import { validateEvent } from '../../src/consumer/validation/validate-event.js';
import { eventFixture, propertiesFixture } from './event-fixtures.js';

describe('Persistencia del evento validado', () => {
  it.each([
    ['incident.created', 'creacion'],
    ['incident.status_changed', 'cambio_estado'],
    ['incident.priority_changed', 'cambio_prioridad'],
    ['incident.assignment_changed', 'cambio_asignacion'],
    ['incident.images_added', 'imagenes_agregadas'],
  ] as const)(
    'traduce %s y conserva cambios y motivo',
    async (action, sqlAction) => {
      const input = eventFixture(action);
      const event = validateEvent(
        Buffer.from(JSON.stringify(input)),
        propertiesFixture(input),
      );
      const insert = vi.fn().mockResolvedValue({});
      const service = new EventStoreService({
        eventoAuditoria: { create: insert },
      } as unknown as PrismaService);
      await service.insert(event);
      expect(insert).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: sqlAction,
          changes: event.changes,
          reasonText: event.reason?.text ?? null,
          reasonTruncated: event.reason?.truncated ?? false,
        }),
      });
      expect(insert.mock.calls[0]![0].data).not.toHaveProperty('receivedAt');
    },
  );
  it('inserta el evento completo dejando receivedAt a SQL y espera su commit', async () => {
    const input = eventFixture();
    const event = validateEvent(
      Buffer.from(JSON.stringify(input)),
      propertiesFixture(input),
    );
    let confirm!: (value: unknown) => void;
    const insert = vi.fn(
      () =>
        new Promise((resolve) => {
          confirm = resolve;
        }),
    );
    const service = new EventStoreService({
      eventoAuditoria: { create: insert },
    } as unknown as PrismaService);
    let finished = false;
    const pendiente = service.insert(event).then((result) => {
      finished = true;
      return result;
    });
    await Promise.resolve();
    expect(finished).toBe(false);
    expect(insert).toHaveBeenCalledWith({
      data: {
        eventId: event.eventId,
        schemaVersion: 1,
        incidentId: event.incidentId,
        incidentVersion: 1n,
        action: 'cambio_prioridad',
        actorType: 'user',
        actorId: event.actor.id,
        actorRole: 'admin',
        occurredAt: new Date(event.occurredAt),
        correlationId: event.correlationId,
        reasonText: 'Cambio confirmado',
        reasonTruncated: false,
        changes: event.changes,
      },
    });
    const row = { eventId: event.eventId, receivedAt: new Date() };
    confirm(row);
    await expect(pendiente).resolves.toBe(row);
  });
  it('propaga errores SQL incluidos resultados inciertos sin reinsertar', async () => {
    const input = eventFixture();
    const event = validateEvent(
      Buffer.from(JSON.stringify(input)),
      propertiesFixture(input),
    );
    const error = new Error('resultado incierto');
    const insert = vi.fn().mockRejectedValue(error);
    const service = new EventStoreService({
      eventoAuditoria: { create: insert },
    } as unknown as PrismaService);
    await expect(service.insert(event)).rejects.toBe(error);
    expect(insert).toHaveBeenCalledOnce();
  });
});
