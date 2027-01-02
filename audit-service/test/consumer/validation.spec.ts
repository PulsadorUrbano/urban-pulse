import { describe, expect, it } from 'vitest';
import { InvalidEventError } from '../../src/consumer/validation/event-error.js';
import { parseStrictJson } from '../../src/consumer/validation/strict-json.js';
import { ACTIONS } from '../../src/contracts/audit-event.js';
import { validateEvent } from '../../src/consumer/validation/validate-event.js';
import { eventFixture, IDS, propertiesFixture } from './event-fixtures.js';

const read = (textValue: string) => parseStrictJson(Buffer.from(textValue));
const validar = (event: Record<string, unknown>) =>
  validateEvent(Buffer.from(JSON.stringify(event)), propertiesFixture(event));
describe('Lectura estricta de JSON', () => {
  it.each([
    '{"a":1,"a":2}',
    '{"a":1,"\\u0061":2}',
    '{"a":{"b":1,"b":2}}',
    '{"a":[{"b":1,"b":2}]}',
  ])('rechaza claves duplicadas decodificadas: %s', (textValue) => {
    expect(() => read(textValue)).toThrow(InvalidEventError);
  });
  it.each([
    '',
    ' ',
    '\ufeff{}',
    '{}x',
    '{}{}',
    '{"a":01}',
    '{"a":+1}',
    '{"a":1.}',
    '{"a":.1}',
    '[1,]',
    '{"a":true,}',
    '//x\n{}',
    '{"a":NaN}',
    '{"a":Infinity}',
    '"sin fin',
    '"salto\n"',
    '"\\x10"',
  ])('rechaza sintaxis inválida: %s', (textValue) => {
    expect(() => read(textValue)).toThrow(InvalidEventError);
  });
  it.each([
    '1.0000000000000001',
    '9007199254740991.1',
    '9007199254740992',
    '1e1000000000',
    '1e-1000000000',
    '0.1',
  ])('no redondea fracciones ni desborda: %s', (textValue) => {
    expect(() => read(textValue)).toThrow(InvalidEventError);
  });
  it.each(['1', '1.0', '1e0', '100e-2', '0.01e2', '9007199254740991'])(
    'acepta enteros exactos: %s',
    (textValue) => {
      expect(read(textValue)).toBe(Number(textValue));
    },
  );
  it.each(['"\\u0000"', '"\\ud800"', '"\\udc00"', '"\\ud800x"'])(
    'rechaza cadenas no representables: %s',
    (textValue) => {
      expect(() => read(textValue)).toThrow(InvalidEventError);
    },
  );
  it('admite Unicode suplementario y escapes equivalentes', () => {
    expect(read('"\\ud800\\udc00"')).toBe('\u{10000}');
    expect(read('{"\\u0061":"\\u0062"}')).toEqual({ a: 'b' });
  });
  it('no modifica prototipos ni interpreta propiedades especiales', () => {
    const result = read('{"__proto__":{"contaminado":true},"constructor":1}');
    expect(Object.getPrototypeOf(result)).toBeNull();
    expect(result).toHaveProperty('__proto__');
    expect({}).not.toHaveProperty('contaminado');
  });
  it('rechaza UTF-8 inválido y profundidad excesiva', () => {
    expect(() =>
      parseStrictJson(Buffer.from([0x22, 0xc0, 0xaf, 0x22])),
    ).toThrow(InvalidEventError);
    expect(() => read('['.repeat(10) + '0' + ']'.repeat(10))).toThrow(
      InvalidEventError,
    );
  });
  it('acepta exactamente 65536 bytes y rechaza el siguiente', () => {
    expect(read('{}' + ' '.repeat(65534))).toEqual({});
    expect(() => read('{}' + ' '.repeat(65535))).toThrow(InvalidEventError);
  });
});

describe('Contrato v1 de auditoría', () => {
  it.each(ACTIONS)('acepta %s sin cambiar su contenido', (action) => {
    const event = eventFixture(action);
    expect(validar(event)).toEqual(event);
  });
  it('admite prioridad automática, igualdad y versión máxima', () => {
    const event = eventFixture();
    event.actor = { type: 'service', id: 'backend.priority' };
    event.incidentVersion = Number.MAX_SAFE_INTEGER;
    event.changes = { priority: { before: 'low', after: 'low' } };
    expect(validar(event)).toEqual(event);
  });
  it.each([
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
  ])('rechaza ausencia de %s', (field) => {
    const event = eventFixture();
    delete event[field];
    expect(() => validar(event)).toThrow(InvalidEventError);
  });
  it.each([
    ['schemaVersion', 2],
    ['schemaVersion', '1'],
    ['incidentVersion', 0],
    ['incidentVersion', -1],
    ['incidentVersion', 1.5],
    ['incidentVersion', '1'],
    ['incidentVersion', null],
    ['eventId', 'AAAAAAAA-1111-4111-8111-111111111111'],
    ['eventId', IDS[0].replace('-4111-', '-5111-')],
    ['correlationId', '44444444-4444-5444-8444-444444444444'],
    ['incidentId', 'no-uuid'],
    ['occurredAt', '2026-02-30T10:00:00.123Z'],
    ['occurredAt', '2026-12-13T10:00:00Z'],
    ['occurredAt', '0000-12-13T10:00:00.123Z'],
    ['occurredAt', '2026-12-13T10:00:00.123+00:00'],
    ['action', 'incident.unknown'],
    ['receivedAt', '2026-12-13T10:00:00.123Z'],
    ['changes', []],
    ['actor', null],
    ['actor', { type: 'user', id: IDS[2] }],
    ['actor', { type: 'user', id: IDS[2], role: 'civic' }],
    ['actor', { type: 'service', id: 'backend.priority', role: 'admin' }],
    ['actor', { type: 'service', id: 'otro' }],
    ['reason', null],
    ['reason', { text: ' ', truncated: false }],
    ['reason', { text: ' x', truncated: false }],
    ['reason', { text: 'x', truncated: true }],
    ['reason', { text: 'x', truncated: false, extra: true }],
    ['reason', { text: 'x', truncated: 0 }],
    ['changes', { priority: { before: null, after: 'high' } }],
    ['changes', { priority: { before: 'low' } }],
    ['changes', { priority: { before: 'low', after: 'high', extra: 1 } }],
  ])('rechaza campo/variante inválidos: %s = %j', (field, value) => {
    const event = eventFixture();
    event[field as string] = value;
    expect(() => validar(event)).toThrow(InvalidEventError);
  });
  it('cuenta puntos de código y no unidades UTF-16', () => {
    const event = eventFixture();
    event.reason = { text: '\u{10000}'.repeat(1000), truncated: true };
    expect(validar(event)).toEqual(event);
    event.reason = { text: '\u{10000}'.repeat(1001), truncated: false };
    expect(() => validar(event)).toThrow(InvalidEventError);
  });
  it('conserva un blanco final creado al truncar el motivo ya recortado por el productor', () => {
    const event = eventFixture();
    const textoProductor = Array.from(('x'.repeat(999) + ' resto').trim())
      .slice(0, 1000)
      .join('');
    event.reason = { text: textoProductor, truncated: true };
    expect(validar(event).reason).toEqual({
      text: textoProductor,
      truncated: true,
    });
    event.reason = { text: textoProductor, truncated: false };
    expect(() => validar(event)).toThrow(InvalidEventError);
  });
  it('comprueba combinaciones de roles para cada acción', () => {
    const roles = [
      'civic',
      'admin',
      'administrative',
      'department',
      'team',
      'technician',
      'analyst',
      'auditor',
    ];
    for (const action of ACTIONS)
      for (const role of roles) {
        const event = eventFixture(action);
        event.actor = { type: 'user', id: IDS[2], role };
        const allowedValues =
          action === 'incident.created' || action === 'incident.images_added'
            ? ['civic']
            : action === 'incident.priority_changed'
              ? ['admin', 'administrative']
              : action === 'incident.assignment_changed'
                ? ['admin', 'administrative', 'department']
                : [
                    'admin',
                    'administrative',
                    'department',
                    'team',
                    'technician',
                  ];
        if (allowedValues.includes(role)) expect(validar(event)).toEqual(event);
        else expect(() => validar(event)).toThrow(InvalidEventError);
      }
  });
  it.each([
    ['incident.created', { status: { before: null, after: 'validated' } }],
    [
      'incident.status_changed',
      { status: { before: 'reported', after: 'reported' } },
    ],
    [
      'incident.assignment_changed',
      {
        departmentId: { before: null, after: null },
        teamId: { before: null, after: IDS[0] },
        technicianId: { before: null, after: null },
      },
    ],
    [
      'incident.images_added',
      { imageIds: { before: [IDS[0]], after: [IDS[0]] } },
    ],
    [
      'incident.images_added',
      { imageIds: { before: [IDS[0]], after: [IDS[1], IDS[2]] } },
    ],
    [
      'incident.images_added',
      { imageIds: { before: [], after: [IDS[1], IDS[0]] } },
    ],
    [
      'incident.images_added',
      { imageIds: { before: [], after: [IDS[0], IDS[0]] } },
    ],
  ] as const)('rechaza changes incompatible: %s', (action, changes) => {
    const event = eventFixture(action);
    event.changes = changes;
    expect(() => validar(event)).toThrow(InvalidEventError);
  });
  it('admite asignación sin cambio de estado ni motivo y rechaza actor servicio fuera de prioridad', () => {
    const event = eventFixture('incident.assignment_changed');
    event.reason = null;
    const changes = event.changes as Record<string, unknown>;
    delete changes.status;
    expect(validar(event)).toEqual(event);
    event.actor = { type: 'service', id: 'backend.priority' };
    expect(() => validar(event)).toThrow(InvalidEventError);
  });
  it.each([
    'contentType',
    'contentEncoding',
    'deliveryMode',
    'messageId',
    'correlationId',
    'type',
  ] as const)('rechaza AMQP discordante: %s', (field) => {
    const event = eventFixture();
    const properties = propertiesFixture(event);
    delete properties[field];
    expect(() =>
      validateEvent(Buffer.from(JSON.stringify(event)), properties),
    ).toThrow('TRANSPORTE_INVALIDO');
  });
});
