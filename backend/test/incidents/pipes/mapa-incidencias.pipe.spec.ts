import { BadRequestException } from '@nestjs/common';
import { IncidentStatus } from '../../../src/generated/prisma/enums.js';
import { MapaIncidenciasPipe } from '../../../src/incidents/pipes/mapa-incidencias.pipe.js';

describe('Validación del mapa municipal', () => {
  const pipe = new MapaIncidenciasPipe();
  const consulta = { bbox: '-4.5,36.6,-4.3,36.8', zoom: '12.5' };
  const categoria = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const otraCategoria = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const categorias = Array.from(
    { length: 101 },
    (_, indice) =>
      `aaaaaaaa-aaaa-4aaa-8aaa-${indice.toString(16).padStart(12, '0')}`,
  );

  it('normaliza filtros múltiples sin cambiar el contrato de los filtros anteriores', async () => {
    await expect(
      pipe.transform({
        ...consulta,
        statuses: 'reported,reopened',
        categoryIds: `${categoria.toUpperCase()},${otraCategoria}`,
        since: '2026-11-27T15:30:00.123Z',
        to: '2026-12-04',
        priority: 'high',
      }),
    ).resolves.toEqual({
      bbox: [-4.5, 36.6, -4.3, 36.8],
      zoom: 12.5,
      limit: 500,
      statuses: ['reported', 'reopened'],
      categoryIds: [categoria, otraCategoria],
      since: '2026-11-27T15:30:00.123Z',
      filtros: { order: 'newest', priority: 'high', to: '2026-12-04' },
    });
  });

  it('acepta ocho estados y cien categorías sin truncar listas', async () => {
    await expect(
      pipe.transform({
        ...consulta,
        statuses: Object.values(IncidentStatus).join(','),
        categoryIds: categorias.slice(0, 100).join(','),
      }),
    ).resolves.toMatchObject({
      statuses: Object.values(IncidentStatus),
      categoryIds: categorias.slice(0, 100),
    });
  });

  it('acepta un único estado y categoría en los filtros múltiples', async () => {
    await expect(
      pipe.transform({
        ...consulta,
        statuses: 'closed',
        categoryIds: categoria,
      }),
    ).resolves.toMatchObject({
      statuses: ['closed'],
      categoryIds: [categoria],
    });
  });

  it('acepta el último milisegundo del día to y el día bisiesto real', async () => {
    await expect(
      pipe.transform({
        ...consulta,
        since: '2024-02-29T23:59:59.999Z',
        to: '2024-02-29',
      }),
    ).resolves.toMatchObject({ since: '2024-02-29T23:59:59.999Z' });
  });

  it.each([
    { statuses: '' },
    { statuses: null },
    { statuses: ['reported'] },
    { statuses: { valor: 'reported' } },
    { statuses: 1 },
    { statuses: 'reported,reported' },
    { statuses: 'reported,' },
    { statuses: 'reported, validated' },
    { statuses: 'inventado' },
    { statuses: `${Object.values(IncidentStatus).join(',')},reported` },
    { status: 'reported', statuses: 'reported' },
    { categoryIds: '' },
    { categoryIds: null },
    { categoryIds: [categoria] },
    { categoryIds: { valor: categoria } },
    { categoryIds: 1 },
    { categoryIds: 'invalida' },
    { categoryIds: `${categoria},` },
    { categoryIds: `${categoria},${categoria.toUpperCase()}` },
    { categoryIds: categorias.join(',') },
    { categoryId: categoria, categoryIds: otraCategoria },
    { since: '' },
    { since: null },
    { since: ['2026-12-04T00:00:00.000Z'] },
    { since: { valor: '2026-12-04T00:00:00.000Z' } },
    { since: 1 },
    { since: '2026-02-30T00:00:00.000Z' },
    { since: '2025-02-29T00:00:00.000Z' },
    { since: '2026-12-04' },
    { since: '2026-12-04T00:00:00Z' },
    { since: '2026-12-04T24:00:00.000Z' },
    { since: '2026-12-04T00:00:00.000+00:00' },
    { since: '2026-12-04T00:00:00.000Z ' },
    { since: '2026-11-27T15:30:00.000Z', from: '2026-11-27' },
    { since: '2026-12-05T00:00:00.000Z', to: '2026-12-04' },
    { since: '2026-12-06T00:00:00.000Z', to: '2026-12-04' },
  ])(
    'rechaza extensiones inválidas o combinaciones ambiguas: %j',
    async (cambio) => {
      await expect(
        pipe.transform({ ...consulta, ...cambio }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('normaliza coordenadas y reutiliza los filtros del listado', async () => {
    await expect(
      pipe.transform({
        ...consulta,
        status: 'reported',
        priority: 'high',
        from: '2026-11-01',
      }),
    ).resolves.toEqual({
      bbox: [-4.5, 36.6, -4.3, 36.8],
      zoom: 12.5,
      limit: 500,
      filtros: {
        order: 'newest',
        status: 'reported',
        priority: 'high',
        from: '2026-11-01',
      },
    });
  });

  it.each([
    { bbox: '-4.5,36.6,-4.3' },
    { bbox: ',36.6,-4.3,36.8' },
    { bbox: '-4.3,36.6,-4.5,36.8' },
    { bbox: '-181,36,180,37' },
    { bbox: '-4,36,-3,91' },
    { bbox: 'NaN,36,-3,37' },
    { bbox: ['-4,36,-3,37'] },
    { zoom: '-1' },
    { zoom: '22.1' },
    { zoom: ['12'] },
    { zoom: '' },
    { limit: '0' },
    { limit: '1001' },
    { limit: '1.5' },
    { limit: null },
    { status: 'unknown' },
    { priority: ['low', 'high'] },
    { categoryId: 'invalid' },
    { from: '2026-02-30' },
    { from: '2026-12-01', to: '2026-11-01' },
    { civicId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    { departmentId: 'otro' },
    { order: 'newest' },
    { cursor: 'abc' },
  ])('rechaza entradas inválidas: %j', async (cambio) => {
    await expect(pipe.transform({ ...consulta, ...cambio })).rejects.toThrow();
  });

  it('acepta los extremos del contrato', async () => {
    await expect(
      pipe.transform({ bbox: '-180,-90,180,90', zoom: '22', limit: '1000' }),
    ).resolves.toMatchObject({
      bbox: [-180, -90, 180, 90],
      zoom: 22,
      limit: 1000,
    });
  });
});
