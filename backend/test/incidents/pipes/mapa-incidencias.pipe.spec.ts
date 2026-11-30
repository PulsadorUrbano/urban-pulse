import { MapaIncidenciasPipe } from '../../../src/incidents/pipes/mapa-incidencias.pipe.js';

describe('Validación del mapa municipal', () => {
  const pipe = new MapaIncidenciasPipe();
  const consulta = { bbox: '-4.5,36.6,-4.3,36.8', zoom: '12.5' };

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
