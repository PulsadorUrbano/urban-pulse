import {
  ACTIONS,
  type EventAction,
  type ChangeValue,
  type EventActor,
  type ValidatedEvent,
  type EventProperties,
} from '../../contracts/audit-event.js';
import { InvalidEventError } from './event-error.js';
import { parseStrictJson } from './strict-json.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const STATUSES = [
  'reported',
  'validated',
  'rejected',
  'assigned',
  'in_progress',
  'resolved',
  'reopened',
  'closed',
];
const PRIORITIES = ['low', 'medium', 'high'];
const ASSIGNMENT = ['departmentId', 'teamId', 'technicianId'];
function assert(condition: unknown): asserts condition {
  if (!condition) throw new InvalidEventError('CONTRATO_INVALIDO');
}
function object(value: unknown): Record<string, unknown> {
  assert(value !== null && typeof value === 'object' && !Array.isArray(value));
  return value as Record<string, unknown>;
}
function keys(
  value: Record<string, unknown>,
  expectedValues: readonly string[],
): void {
  assert(
    Object.keys(value).length === expectedValues.length &&
      expectedValues.every((key) => Object.hasOwn(value, key)),
  );
}
function uuid(value: unknown, v4 = false): string {
  assert(typeof value === 'string' && (v4 ? UUID_V4 : UUID).test(value));
  return value;
}
function reference(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && UUID.test(value));
}
function images(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 8 &&
    value.every(
      (id: unknown, index: number) =>
        typeof id === 'string' &&
        UUID.test(id) &&
        (index === 0 || value[index - 1] < id),
    )
  );
}

export function validateEvent(
  body: Buffer,
  properties: EventProperties,
): ValidatedEvent {
  const input = object(parseStrictJson(body));
  keys(input, [
    'schemaVersion',
    'eventId',
    'incidentId',
    'incidentVersion',
    'action',
    'actor',
    'occurredAt',
    'correlationId',
    'reason',
    'changes',
  ]);
  assert(
    input.schemaVersion === 1 &&
      Number.isSafeInteger(input.incidentVersion) &&
      (input.incidentVersion as number) > 0,
  );
  const eventId = uuid(input.eventId, true);
  const incidentId = uuid(input.incidentId);
  const correlationId = uuid(input.correlationId, true);
  assert(
    typeof input.action === 'string' &&
      ACTIONS.includes(input.action as EventAction),
  );
  const action = input.action as EventAction;
  const date = input.occurredAt;
  assert(
    typeof date === 'string' &&
      /^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(date),
  );
  assert(
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date,
  );
  const actorInput = object(input.actor);
  let actor: EventActor;
  if (actorInput.type === 'service') {
    keys(actorInput, ['type', 'id']);
    assert(
      actorInput.id === 'backend.priority' &&
        action === 'incident.priority_changed',
    );
    actor = { type: 'service', id: 'backend.priority' };
  } else {
    keys(actorInput, ['type', 'id', 'role']);
    assert(actorInput.type === 'user');
    const roles =
      action === 'incident.created' || action === 'incident.images_added'
        ? ['civic']
        : action === 'incident.priority_changed'
          ? ['admin', 'administrative']
          : action === 'incident.assignment_changed'
            ? ['admin', 'administrative', 'department']
            : ['admin', 'administrative', 'department', 'team', 'technician'];
    assert(
      typeof actorInput.role === 'string' && roles.includes(actorInput.role),
    );
    actor = { type: 'user', id: uuid(actorInput.id), role: actorInput.role };
  }
  let reason: ValidatedEvent['reason'] = null;
  if (action === 'incident.created' || action === 'incident.images_added')
    assert(input.reason === null);
  else if (input.reason === null)
    assert(action === 'incident.assignment_changed');
  else {
    const reasonValue = object(input.reason);
    keys(reasonValue, ['text', 'truncated']);
    assert(
      typeof reasonValue.text === 'string' &&
        reasonValue.text.trim().length > 0 &&
        reasonValue.text.trimStart() === reasonValue.text &&
        typeof reasonValue.truncated === 'boolean',
    );
    // El productor recorta extremos ANTES de truncar: el corte puede terminar en blanco.
    if (!reasonValue.truncated)
      assert(reasonValue.text.trimEnd() === reasonValue.text);
    const size = Array.from(reasonValue.text).length;
    assert(size <= 1000 && (!reasonValue.truncated || size === 1000));
    reason = { text: reasonValue.text, truncated: reasonValue.truncated };
  }
  const changesInput = object(input.changes);
  const expectedItems =
    action === 'incident.created'
      ? ['status', 'priority', 'categoryId', 'urbanAssetId', ...ASSIGNMENT]
      : action === 'incident.status_changed'
        ? ['status']
        : action === 'incident.priority_changed'
          ? ['priority']
          : action === 'incident.images_added'
            ? ['imageIds']
            : [
                ...ASSIGNMENT,
                ...(Object.hasOwn(changesInput, 'status') ? ['status'] : []),
              ];
  keys(changesInput, expectedItems);
  const changes: ValidatedEvent['changes'] = {};
  for (const field of expectedItems) {
    const pair = object(changesInput[field]);
    keys(pair, ['before', 'after']);
    const { before, after } = pair;
    if (action === 'incident.created') {
      assert(before === null);
      if (field === 'status') assert(after === 'reported');
      else if (field === 'priority') assert(after === 'low');
      else if (ASSIGNMENT.includes(field)) assert(after === null);
      else assert(reference(after));
    } else if (field === 'status') {
      assert(
        typeof before === 'string' &&
          STATUSES.includes(before) &&
          typeof after === 'string' &&
          STATUSES.includes(after) &&
          before !== after,
      );
      if (action === 'incident.assignment_changed')
        assert(after === 'assigned');
    } else if (field === 'priority') {
      assert(
        typeof before === 'string' &&
          PRIORITIES.includes(before) &&
          typeof after === 'string' &&
          PRIORITIES.includes(after),
      );
    } else if (field === 'imageIds') {
      assert(
        images(before) &&
          images(after) &&
          after.length > before.length &&
          before.every((id) => after.includes(id)),
      );
    } else {
      assert(reference(before) && reference(after));
      if (field !== 'technicianId') assert(after !== null);
    }
    changes[field] = {
      before: before as ChangeValue,
      after: after as ChangeValue,
    };
  }
  if (
    properties.contentType !== 'application/json' ||
    properties.contentEncoding !== 'utf-8' ||
    properties.deliveryMode !== 2 ||
    properties.messageId !== eventId ||
    properties.correlationId !== correlationId ||
    properties.type !== action
  ) {
    throw new InvalidEventError('TRANSPORTE_INVALIDO');
  }
  return {
    schemaVersion: 1,
    eventId,
    incidentId,
    incidentVersion: input.incidentVersion as number,
    action,
    actor,
    occurredAt: date,
    correlationId,
    reason,
    changes,
  };
}
