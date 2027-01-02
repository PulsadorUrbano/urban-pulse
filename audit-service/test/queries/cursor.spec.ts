import { describe, it, expect } from 'vitest';
import { AuditCursor } from '../../src/queries/cursor.js';
import { parseListQuery } from '../../src/queries/validation.js';
const position = {
  occurredAt: '2026-12-13T23:59:59.999Z',
  eventId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};
const key = Buffer.alloc(32, 1);
describe('Cursor autenticado', () => {
  it('es opaco y usa nonce nuevo, admite cambiar límite y orden de filtros', () => {
    const codificador = new AuditCursor(key);
    const filters = parseListQuery(
      '/?action=incident.created&actorType=user&limit=1',
    );
    const cursor = codificador.create(position, filters);
    expect(cursor).not.toContain('incident.created');
    expect(codificador.create(position, filters)).not.toBe(cursor);
    expect(
      codificador.read(
        cursor,
        parseListQuery('/?actorType=user&limit=100&action=incident.created'),
      ),
    ).toEqual(position);
  });
  it('rechaza manipulación, filtros distintos y clave rotada', () => {
    const codificador = new AuditCursor(key);
    const filters = parseListQuery('/');
    const cursor = codificador.create(position, filters);
    for (const value of [
      'base64',
      'v2.' + cursor.slice(3),
      cursor + '=',
      cursor.slice(0, 25) + (cursor[25] === 'A' ? 'B' : 'A') + cursor.slice(26),
    ])
      expect(() => codificador.read(value, filters)).toThrow();
    expect(() =>
      codificador.read(cursor, parseListQuery('/?actorType=user')),
    ).toThrow();
    expect(() =>
      new AuditCursor(Buffer.alloc(32, 2)).read(cursor, filters),
    ).toThrow();
  });
});
