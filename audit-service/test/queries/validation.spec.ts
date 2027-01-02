import { describe, it, expect } from 'vitest';
import {
  parseListQuery,
  detail,
  statistics,
  canonicalFilters,
  exclusiveEnd,
} from '../../src/queries/validation.js';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
describe('Filtros de consultas', () => {
  it('normaliza UUID y combina filtros', () => {
    expect(
      parseListQuery(
        '/?incidentId=' +
          id.toUpperCase() +
          '&actorType=service&actorId=backend.priority&action=incident.priority_changed&from=2024-02-29&limit=100',
      ),
    ).toEqual({
      incidentId: id,
      actorType: 'service',
      actorId: 'backend.priority',
      action: 'incident.priority_changed',
      from: '2024-02-29',
      limit: 100,
    });
  });
  it.each([
    'foo=1',
    'limit=',
    'limit=0',
    'limit=101',
    'limit=1.0',
    'limit=1e2',
    'limit=01',
    'limit=+1',
    'limit=1&limit=1',
    'actorId=' + id,
    'actorType=service&actorId=' + id,
    'actorType=user&actorId=backend.priority',
    'from=2023-02-29',
    'to=2026-04-31',
    'from=2026-02-02&to=2026-02-01',
    'actor[type]=user',
    'actor.type=user',
    'action=desconocida',
    'incidentId=null',
    'from=0000-01-01',
    'from=2026-01-01T00:00:00Z',
    '%6cimit=1&limit=2',
    'cursor=' + 'x'.repeat(4097),
  ])('rechaza %s', (query) => {
    expect(() => parseListQuery('/?' + query)).toThrow();
  });
  it('admite extremos separados en listado y no en indicadores', () => {
    expect(parseListQuery('/?to=2026-01-01').to).toBe('2026-01-01');
    expect(() => statistics('/?to=2026-01-01')).toThrow();
  });
  it('no admite query en detalle y distingue UUID inválido', () => {
    expect(detail('/', id.toUpperCase())).toBe(id);
    expect(() => detail('/?limit=1', id)).toThrow();
    expect(() => detail('/', 'no-uuid')).toThrow();
  });
  it('canoniza filtros sin depender de orden o limit', () => {
    expect(
      canonicalFilters(parseListQuery('/?actorType=user&incidentId=' + id)),
    ).toBe(
      canonicalFilters(
        parseListQuery(
          '/?incidentId=' + id.toUpperCase() + '&actorType=user&limit=5',
        ),
      ),
    );
  });
  it('conserva extremos calendarios válidos sin normalizar días imposibles', () => {
    expect(parseListQuery('/?from=0001-01-01&to=9999-12-31').from).toBe(
      '0001-01-01',
    );
    expect(exclusiveEnd('9999-12-31').toISOString()).toBe(
      '+010000-01-01T00:00:00.000Z',
    );
  });
});
