import type {
  EventAction,
  EventProperties,
} from '../../src/contracts/audit-event.js';
import type { ConsumeMessage } from 'amqplib';

export function messageFixture(): ConsumeMessage {
  return {
    content: Buffer.from(JSON.stringify(eventFixture())),
    properties: { ...propertiesFixture(), headers: {} },
    fields: {},
  } as ConsumeMessage;
}

export const IDS = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
];

export function eventFixture(
  action: EventAction = 'incident.priority_changed',
): Record<string, unknown> {
  const change = (before: unknown, after: unknown) => ({ before, after });
  const changes =
    action === 'incident.created'
      ? {
          status: change(null, 'reported'),
          priority: change(null, 'low'),
          categoryId: change(null, null),
          urbanAssetId: change(null, IDS[3]),
          departmentId: change(null, null),
          teamId: change(null, null),
          technicianId: change(null, null),
        }
      : action === 'incident.priority_changed'
        ? { priority: change('low', 'high') }
        : action === 'incident.status_changed'
          ? { status: change('reported', 'validated') }
          : action === 'incident.assignment_changed'
            ? {
                departmentId: change(null, IDS[2]),
                teamId: change(null, IDS[3]),
                technicianId: change(null, null),
                status: change('validated', 'assigned'),
              }
            : { imageIds: change([IDS[0]], [IDS[0], IDS[1]]) };
  return {
    schemaVersion: 1,
    eventId: IDS[0],
    incidentId: IDS[1],
    incidentVersion: 1,
    action,
    actor: {
      type: 'user',
      id: IDS[2],
      role:
        action === 'incident.created' || action === 'incident.images_added'
          ? 'civic'
          : 'admin',
    },
    occurredAt: '2026-12-13T10:00:00.123Z',
    correlationId: IDS[3],
    reason:
      action === 'incident.created' || action === 'incident.images_added'
        ? null
        : { text: 'Cambio confirmado', truncated: false },
    changes,
  };
}
export function propertiesFixture(
  event: Record<string, unknown> = eventFixture(),
): EventProperties {
  return {
    contentType: 'application/json',
    contentEncoding: 'utf-8',
    deliveryMode: 2,
    messageId: event.eventId as string,
    correlationId: event.correlationId as string,
    type: event.action as string,
  };
}
