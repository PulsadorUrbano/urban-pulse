import { describe, it, expect, vi } from 'vitest';
import { buildStatistics } from '../../src/queries/statistics.js';
import { statistics } from '../../src/queries/validation.js';
import { QueriesService } from '../../src/queries/queries.service.js';
import type { PrismaService } from '../../src/persistence/prisma.service.js';
describe('Indicadores UTC consistentes', () => {
  it('resuelve últimos 30 días incluyendo hoy según UTC', () => {
    expect(statistics('/', new Date('2026-01-01T00:01:00Z'))).toMatchObject({
      from: '2025-12-03',
      to: '2026-01-01',
      granularity: 'day',
    });
  });
  it('admite 366 días bisiestos y rechaza 367', () => {
    expect(statistics('/?from=2024-01-01&to=2024-12-31').to).toBe('2024-12-31');
    expect(() => statistics('/?from=2024-01-01&to=2025-01-01')).toThrow();
  });
  it.each([
    'limit=1',
    'cursor=algo',
    'granularity=hour',
    'from=2026-01-01',
    'to=2026-01-01',
    'granularity=day&granularity=week',
  ])('rechaza %s', (query) => expect(() => statistics('/?' + query)).toThrow());
  it('incluye acciones vacías y días de cero', () => {
    const query = statistics('/?from=2024-02-28&to=2024-03-01');
    const result = buildStatistics(
      [
        {
          action: 'incident.created',
          inicio: new Date('2024-02-29T00:00:00Z'),
          cantidad: 2n,
        },
      ],
      query,
    );
    expect(result.total).toBe(2);
    expect(result.byAction.map((row) => row.count)).toEqual([2, 0, 0, 0, 0]);
    expect(result.series.map((row) => row.count)).toEqual([0, 2, 0]);
    expect(result.coverageStartedAt).toBeNull();
  });
  it('semanas desde lunes recortadas en ambos extremos y entre años', () => {
    const query = statistics(
      '/?from=2026-12-30&to=2027-01-05&granularity=week',
    );
    const result = buildStatistics(
      [
        {
          action: 'incident.status_changed',
          inicio: new Date('2026-12-28T00:00:00Z'),
          cantidad: 3n,
        },
      ],
      query,
    );
    expect(result.series).toEqual([
      {
        start: '2026-12-30T00:00:00.000Z',
        end: '2027-01-04T00:00:00.000Z',
        count: 3,
      },
      {
        start: '2027-01-04T00:00:00.000Z',
        end: '2027-01-06T00:00:00.000Z',
        count: 0,
      },
    ]);
  });
  it('meses recortados y máximo año 9999', () => {
    const query = statistics(
      '/?from=9999-11-15&to=9999-12-31&granularity=month',
    );
    expect(buildStatistics([], query).series).toEqual([
      {
        start: '9999-11-15T00:00:00.000Z',
        end: '9999-12-01T00:00:00.000Z',
        count: 0,
      },
      {
        start: '9999-12-01T00:00:00.000Z',
        end: '+010000-01-01T00:00:00.000Z',
        count: 0,
      },
    ]);
  });
  it('una única sentencia aplica todos los filtros al conjunto completo', async () => {
    const getStatus = vi.fn().mockResolvedValue([
      {
        action: 'incident.priority_changed',
        inicio: new Date('2026-12-01T00:00:00Z'),
        cantidad: 11n,
      },
    ]);
    const service = new QueriesService(
      { $queryRaw: getStatus } as unknown as PrismaService,
      { enabled: true, token: '', cursorKey: Buffer.alloc(32, 1) },
    );
    const query = statistics(
      '/?from=2026-12-01&to=2026-12-31&actorType=service&actorId=backend.priority&action=incident.priority_changed&incidentId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    );
    const result = await service.statistics(query);
    expect(getStatus).toHaveBeenCalledTimes(1);
    expect(result.total).toBe(11);
    expect(result.series.reduce((suma, row) => suma + row.count, 0)).toBe(11);
    expect(result.byAction.reduce((suma, row) => suma + row.count, 0)).toBe(11);
    const sql = getStatus.mock.calls[0][0];
    expect(sql.values).toContain('backend.priority');
    expect(sql.values).toContain('incident.priority_changed');
    expect(sql.text).not.toContain('backend.priority');
  });
  it('rechaza desbordamientos y propaga error SQL sin dar ceros', async () => {
    const query = statistics('/?from=2026-12-01&to=2026-12-01');
    expect(() =>
      buildStatistics(
        [
          {
            action: 'incident.created',
            inicio: new Date('2026-12-01T00:00:00Z'),
            cantidad: 9007199254740992n,
          },
        ],
        query,
      ),
    ).toThrow();
    const service = new QueriesService(
      {
        $queryRaw: vi.fn().mockRejectedValue(new Error('SQL privado')),
      } as unknown as PrismaService,
      { enabled: true, token: '', cursorKey: Buffer.alloc(32, 1) },
    );
    await expect(service.statistics(query)).rejects.toThrow();
  });
});
