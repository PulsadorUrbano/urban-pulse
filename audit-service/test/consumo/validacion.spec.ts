import { describe, expect, it } from 'vitest';
import { ErrorEventoInvalido } from '../../src/consumo/validacion/error-evento.js';
import { leerJsonEstricto } from '../../src/consumo/validacion/json-estricto.js';
import { ACCIONES, validarEvento } from '../../src/consumo/validacion/validar-evento.js';
import { eventoPrueba, IDS, propiedadesPrueba } from './eventos-prueba.js';

const leer = (texto: string) => leerJsonEstricto(Buffer.from(texto));
const validar = (evento: Record<string, unknown>) => validarEvento(Buffer.from(JSON.stringify(evento)), propiedadesPrueba(evento));
describe('Lectura estricta de JSON', () => {
  it.each(['{"a":1,"a":2}', '{"a":1,"\\u0061":2}', '{"a":{"b":1,"b":2}}', '{"a":[{"b":1,"b":2}]}'])('rechaza claves duplicadas decodificadas: %s', texto => {
    expect(() => leer(texto)).toThrow(ErrorEventoInvalido);
  });
  it.each(['', ' ', '\ufeff{}', '{}x', '{}{}', '{"a":01}', '{"a":+1}', '{"a":1.}', '{"a":.1}', '[1,]', '{"a":true,}', '//x\n{}', '{"a":NaN}', '{"a":Infinity}', '"sin fin', '"salto\n"', '"\\x10"'])('rechaza sintaxis inválida: %s', texto => {
    expect(() => leer(texto)).toThrow(ErrorEventoInvalido);
  });
  it.each(['1.0000000000000001', '9007199254740991.1', '9007199254740992', '1e1000000000', '1e-1000000000', '0.1'])('no redondea fracciones ni desborda: %s', texto => {
    expect(() => leer(texto)).toThrow(ErrorEventoInvalido);
  });
  it.each(['1', '1.0', '1e0', '100e-2', '0.01e2', '9007199254740991'])('acepta enteros exactos: %s', texto => {
    expect(leer(texto)).toBe(Number(texto));
  });
  it.each(['"\\u0000"', '"\\ud800"', '"\\udc00"', '"\\ud800x"'])('rechaza cadenas no representables: %s', texto => {
    expect(() => leer(texto)).toThrow(ErrorEventoInvalido);
  });
  it('admite Unicode suplementario y escapes equivalentes', () => {
    expect(leer('"\\ud800\\udc00"')).toBe('\u{10000}');
    expect(leer('{"\\u0061":"\\u0062"}')).toEqual({ a: 'b' });
  });
  it('no modifica prototipos ni interpreta propiedades especiales', () => {
    const resultado = leer('{"__proto__":{"contaminado":true},"constructor":1}');
    expect(Object.getPrototypeOf(resultado)).toBeNull();
    expect(resultado).toHaveProperty('__proto__');
    expect({}).not.toHaveProperty('contaminado');
  });
  it('rechaza UTF-8 inválido y profundidad excesiva', () => {
    expect(() => leerJsonEstricto(Buffer.from([0x22, 0xc0, 0xaf, 0x22]))).toThrow(ErrorEventoInvalido);
    expect(() => leer('['.repeat(10) + '0' + ']'.repeat(10))).toThrow(ErrorEventoInvalido);
  });
  it('acepta exactamente 65536 bytes y rechaza el siguiente', () => {
    expect(leer('{}' + ' '.repeat(65534))).toEqual({});
    expect(() => leer('{}' + ' '.repeat(65535))).toThrow(ErrorEventoInvalido);
  });
});

describe('Contrato v1 de auditoría', () => {
  it.each(ACCIONES)('acepta %s sin cambiar su contenido', action => {
    const evento = eventoPrueba(action);
    expect(validar(evento)).toEqual(evento);
  });
  it('admite prioridad automática, igualdad y versión máxima', () => {
    const evento = eventoPrueba();
    evento.actor = { type: 'service', id: 'backend.priority' };
    evento.incidentVersion = Number.MAX_SAFE_INTEGER;
    evento.changes = { priority: { before: 'low', after: 'low' } };
    expect(validar(evento)).toEqual(evento);
  });
  it.each(['schemaVersion', 'eventId', 'incidentId', 'incidentVersion', 'action', 'actor', 'occurredAt', 'correlationId', 'reason', 'changes'])('rechaza ausencia de %s', campo => {
    const evento = eventoPrueba(); delete evento[campo];
    expect(() => validar(evento)).toThrow(ErrorEventoInvalido);
  });
  it.each([
    ['schemaVersion', 2], ['schemaVersion', '1'], ['incidentVersion', 0], ['incidentVersion', -1], ['incidentVersion', 1.5], ['incidentVersion', '1'], ['incidentVersion', null],
    ['eventId', 'AAAAAAAA-1111-4111-8111-111111111111'], ['eventId', IDS[0].replace('-4111-', '-5111-')], ['correlationId', '44444444-4444-5444-8444-444444444444'], ['incidentId', 'no-uuid'],
    ['occurredAt', '2026-02-30T10:00:00.123Z'], ['occurredAt', '2026-12-13T10:00:00Z'], ['occurredAt', '0000-12-13T10:00:00.123Z'], ['occurredAt', '2026-12-13T10:00:00.123+00:00'],
    ['action', 'incident.unknown'], ['receivedAt', '2026-12-13T10:00:00.123Z'], ['changes', []], ['actor', null],
    ['actor', { type: 'user', id: IDS[2] }], ['actor', { type: 'user', id: IDS[2], role: 'civic' }],
    ['actor', { type: 'service', id: 'backend.priority', role: 'admin' }], ['actor', { type: 'service', id: 'otro' }],
    ['reason', null], ['reason', { text: ' ', truncated: false }], ['reason', { text: ' x', truncated: false }], ['reason', { text: 'x', truncated: true }],
    ['reason', { text: 'x', truncated: false, extra: true }], ['reason', { text: 'x', truncated: 0 }],
    ['changes', { priority: { before: null, after: 'high' } }], ['changes', { priority: { before: 'low' } }], ['changes', { priority: { before: 'low', after: 'high', extra: 1 } }],
  ])('rechaza campo/variante inválidos: %s = %j', (campo, valor) => {
    const evento = eventoPrueba(); evento[campo as string] = valor;
    expect(() => validar(evento)).toThrow(ErrorEventoInvalido);
  });
  it('cuenta puntos de código y no unidades UTF-16', () => {
    const evento = eventoPrueba(); evento.reason = { text: '\u{10000}'.repeat(1000), truncated: true };
    expect(validar(evento)).toEqual(evento);
    evento.reason = { text: '\u{10000}'.repeat(1001), truncated: false };
    expect(() => validar(evento)).toThrow(ErrorEventoInvalido);
  });
  it('conserva un blanco final creado al truncar el motivo ya recortado por el productor', () => {
    const evento = eventoPrueba();
    const textoProductor = Array.from(('x'.repeat(999) + ' resto').trim()).slice(0, 1000).join('');
    evento.reason = { text: textoProductor, truncated: true };
    expect(validar(evento).reason).toEqual({ text: textoProductor, truncated: true });
    evento.reason = { text: textoProductor, truncated: false };
    expect(() => validar(evento)).toThrow(ErrorEventoInvalido);
  });
  it('comprueba combinaciones de roles para cada acción', () => {
    const roles = ['civic', 'admin', 'administrative', 'department', 'team', 'technician', 'analyst', 'auditor'];
    for (const action of ACCIONES) for (const role of roles) {
      const evento = eventoPrueba(action); evento.actor = { type: 'user', id: IDS[2], role };
      const permitidos = action === 'incident.created' || action === 'incident.images_added' ? ['civic'] : action === 'incident.priority_changed' ? ['admin', 'administrative'] : action === 'incident.assignment_changed' ? ['admin', 'administrative', 'department'] : ['admin', 'administrative', 'department', 'team', 'technician'];
      if (permitidos.includes(role)) expect(validar(evento)).toEqual(evento);
      else expect(() => validar(evento)).toThrow(ErrorEventoInvalido);
    }
  });
  it.each([
    ['incident.created', { status: { before: null, after: 'validated' } }],
    ['incident.status_changed', { status: { before: 'reported', after: 'reported' } }],
    ['incident.assignment_changed', { departmentId: { before: null, after: null }, teamId: { before: null, after: IDS[0] }, technicianId: { before: null, after: null } }],
    ['incident.images_added', { imageIds: { before: [IDS[0]], after: [IDS[0]] } }],
    ['incident.images_added', { imageIds: { before: [IDS[0]], after: [IDS[1], IDS[2]] } }],
    ['incident.images_added', { imageIds: { before: [], after: [IDS[1], IDS[0]] } }],
    ['incident.images_added', { imageIds: { before: [], after: [IDS[0], IDS[0]] } }],
  ] as const)('rechaza changes incompatible: %s', (action, changes) => {
    const evento = eventoPrueba(action); evento.changes = changes;
    expect(() => validar(evento)).toThrow(ErrorEventoInvalido);
  });
  it('admite asignación sin cambio de estado ni motivo y rechaza actor servicio fuera de prioridad', () => {
    const evento = eventoPrueba('incident.assignment_changed');
    evento.reason = null;
    const changes = evento.changes as Record<string, unknown>; delete changes.status;
    expect(validar(evento)).toEqual(evento);
    evento.actor = { type: 'service', id: 'backend.priority' };
    expect(() => validar(evento)).toThrow(ErrorEventoInvalido);
  });
  it.each(['contentType', 'contentEncoding', 'deliveryMode', 'messageId', 'correlationId', 'type'] as const)('rechaza AMQP discordante: %s', campo => {
    const evento = eventoPrueba(); const propiedades = propiedadesPrueba(evento); delete propiedades[campo];
    expect(() => validarEvento(Buffer.from(JSON.stringify(evento)), propiedades)).toThrow('TRANSPORTE_INVALIDO');
  });
});
