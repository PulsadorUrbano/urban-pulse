import { describe, expect, it } from 'vitest';
import { ErrorEventoInvalido, leerEvento } from '../../src/consumo/evento.js';

const ID = '11111111-1111-4111-8111-111111111111';
const OTRO_ID = '22222222-2222-4222-8222-222222222222';
const base = { schemaVersion: 1, eventId: ID, incidentId: OTRO_ID };
const leer = (valor: unknown) => leerEvento(Buffer.from(JSON.stringify(valor)));

describe('Lectura de eventos', () => {
  it.each(['incident.created', 'incident.priority_changed', 'incident.images_added'])(
    'acepta %s y conserva solo lo necesario',
    (action) => {
      expect(leer({ ...base, action, actor: { id: ID }, reason: null, changes: {} })).toEqual({
        eventId: ID,
        incidentId: OTRO_ID,
        action,
      });
    },
  );

  it('lee el cambio de estado', () => {
    const status = { before: 'in_progress', after: 'resolved' };
    expect(leer({ ...base, action: 'incident.status_changed', changes: { status } })).toMatchObject({
      changes: { status },
    });
  });

  it.each([
    { before: null, after: ID },
    { before: ID, after: null },
  ])('lee el cambio de técnico %o', (technicianId) => {
    const changes = { departmentId: {}, technicianId };
    expect(leer({ ...base, action: 'incident.assignment_changed', changes })).toMatchObject({
      changes: { technicianId },
    });
  });

  it.each([
    ['un cuerpo nulo', null],
    ['una lista', []],
    ['otra versión', { ...base, schemaVersion: 2, action: 'incident.created' }],
    ['un eventId no válido', { ...base, eventId: 'x', action: 'incident.created' }],
    ['una incidencia ausente', { schemaVersion: 1, eventId: ID, action: 'incident.created' }],
    ['una acción desconocida', { ...base, action: 'incident.deleted' }],
    ['un cambio ausente', { ...base, action: 'incident.status_changed' }],
    [
      'un estado desconocido',
      {
        ...base,
        action: 'incident.status_changed',
        changes: { status: { before: 'reported', after: 'otro' } },
      },
    ],
    [
      'un técnico sin valor anterior',
      { ...base, action: 'incident.assignment_changed', changes: { technicianId: { after: ID } } },
    ],
  ])('rechaza %s', (_caso, valor) => {
    expect(() => leer(valor)).toThrow(ErrorEventoInvalido);
  });

  it('rechaza un cuerpo que no es JSON sin repetirlo en el error', () => {
    expect(() => leerEvento(Buffer.from('dato-privado'))).toThrow(ErrorEventoInvalido);
    expect(() => leerEvento(Buffer.from('dato-privado'))).toThrow(/^(?!.*privado)/);
  });
});
