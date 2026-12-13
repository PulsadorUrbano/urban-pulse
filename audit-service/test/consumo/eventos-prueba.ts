import type { AccionEvento, PropiedadesEvento } from '../../src/consumo/validacion/validar-evento.js';
import type { ConsumeMessage } from 'amqplib';

export function mensajePrueba(): ConsumeMessage {
  return { content: Buffer.from(JSON.stringify(eventoPrueba())), properties: { ...propiedadesPrueba(), headers: {} }, fields: {} } as ConsumeMessage;
}

export const IDS = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
];

export function eventoPrueba(action: AccionEvento = 'incident.priority_changed'): Record<string, unknown> {
  const cambio = (before: unknown, after: unknown) => ({ before, after });
  const changes = action === 'incident.created' ? {
    status: cambio(null, 'reported'), priority: cambio(null, 'low'),
    categoryId: cambio(null, null), urbanAssetId: cambio(null, IDS[3]),
    departmentId: cambio(null, null), teamId: cambio(null, null), technicianId: cambio(null, null),
  } : action === 'incident.priority_changed' ? { priority: cambio('low', 'high') }
    : action === 'incident.status_changed' ? { status: cambio('reported', 'validated') }
    : action === 'incident.assignment_changed' ? { departmentId: cambio(null, IDS[2]), teamId: cambio(null, IDS[3]), technicianId: cambio(null, null), status: cambio('validated', 'assigned') }
    : { imageIds: cambio([IDS[0]], [IDS[0], IDS[1]]) };
  return {
    schemaVersion: 1, eventId: IDS[0], incidentId: IDS[1], incidentVersion: 1, action,
    actor: { type: 'user', id: IDS[2], role: action === 'incident.created' || action === 'incident.images_added' ? 'civic' : 'admin' },
    occurredAt: '2026-12-13T10:00:00.123Z', correlationId: IDS[3],
    reason: action === 'incident.created' || action === 'incident.images_added' ? null : { text: 'Cambio confirmado', truncated: false }, changes,
  };
}
export function propiedadesPrueba(evento: Record<string, unknown> = eventoPrueba()): PropiedadesEvento {
  return { contentType: 'application/json', contentEncoding: 'utf-8', deliveryMode: 2, messageId: evento.eventId as string, correlationId: evento.correlationId as string, type: evento.action as string };
}
