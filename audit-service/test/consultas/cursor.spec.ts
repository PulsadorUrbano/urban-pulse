import { describe, it, expect } from 'vitest';
import { CursorAuditoria } from '../../src/consultas/cursor.js';
import { listado } from '../../src/consultas/validacion.js';
const posicion = {
  occurredAt: '2026-12-13T23:59:59.999Z',
  eventId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
};
const clave = Buffer.alloc(32, 1);
describe('Cursor autenticado', () => {
  it('es opaco y usa nonce nuevo, admite cambiar límite y orden de filtros', () => {
    const codificador = new CursorAuditoria(clave);
    const filtros = listado('/?action=incident.created&actorType=user&limit=1');
    const cursor = codificador.crear(posicion, filtros);
    expect(cursor).not.toContain('incident.created');
    expect(codificador.crear(posicion, filtros)).not.toBe(cursor);
    expect(
      codificador.leer(
        cursor,
        listado('/?actorType=user&limit=100&action=incident.created'),
      ),
    ).toEqual(posicion);
  });
  it('rechaza manipulación, filtros distintos y clave rotada', () => {
    const codificador = new CursorAuditoria(clave);
    const filtros = listado('/');
    const cursor = codificador.crear(posicion, filtros);
    for (const valor of [
      'base64',
      'v2.' + cursor.slice(3),
      cursor + '=',
      cursor.slice(0, 25) + (cursor[25] === 'A' ? 'B' : 'A') + cursor.slice(26),
    ])
      expect(() => codificador.leer(valor, filtros)).toThrow();
    expect(() =>
      codificador.leer(cursor, listado('/?actorType=user')),
    ).toThrow();
    expect(() =>
      new CursorAuditoria(Buffer.alloc(32, 2)).leer(cursor, filtros),
    ).toThrow();
  });
});
