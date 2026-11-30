import {
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { MapaIncidenciasService } from '../../../src/incidents/services/mapa-incidencias.service.js';
import type { Prisma } from '../../../src/generated/prisma/client.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import type { ConsultaMapaIncidencias } from '../../../src/incidents/types/mapa-incidencias.js';
import type { UsuarioIncidencias } from '../../../src/incidents/types/usuario-incidencias.js';

describe('Mapa municipal con ámbito y respuestas acotadas', () => {
  const query = vi.fn();
  const servicio = new MapaIncidenciasService({
    $queryRaw: query,
  } as unknown as PrismaService);
  const usuario: UsuarioIncidencias = {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    role: 'admin',
    ciudadanoId: null,
  };
  const consulta: ConsultaMapaIncidencias = {
    bbox: [-4.5, 36.6, -4.3, 36.8],
    zoom: 16,
    limit: 2,
    filtros: { order: 'newest' },
  };
  const sql = () => query.mock.calls[0][0] as Prisma.Sql;

  beforeEach(() => {
    query.mockReset().mockResolvedValue([]);
  });

  it.each(['admin', 'administrative', 'analyst'] as const)(
    'permite consulta global a %s',
    async (role) => {
      await expect(
        servicio.consultar(consulta, { ...usuario, role }),
      ).resolves.toEqual({
        mode: 'points',
        items: [],
        limit: 2,
        truncated: false,
      });
    },
  );

  it.each([
    { role: 'civic' },
    { role: 'department', departamentoId: null },
    { role: 'team', equipoId: null },
    { role: 'technician', equipoId: 'equipo', esTecnico: false },
  ] as const)('deniega un rol o ámbito inadecuado: %j', async (cambio) => {
    await expect(
      servicio.consultar(consulta, { ...usuario, ...cambio }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(query).not.toHaveBeenCalled();
  });

  it.each([
    [
      'department',
      'departmentId',
      { departamentoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
    ],
    ['team', 'teamId', { equipoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }],
    [
      'technician',
      'technicianId',
      { equipoId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', esTecnico: true },
    ],
  ] as const)(
    'aplica el ámbito %s dentro de la consulta SQL',
    async (role, columna, datos) => {
      await servicio.consultar(consulta, { ...usuario, role, ...datos });
      expect(sql().text).toContain(`i."${columna}" = $`);
      expect(sql().values).toContain('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
      if (role === 'technician') expect(sql().values).toContain(usuario.id);
    },
  );

  it('combina ventana y filtros sin interpolar valores en SQL', async () => {
    const categoria = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    await servicio.consultar(
      {
        ...consulta,
        filtros: {
          order: 'newest',
          status: 'reported',
          priority: 'high',
          categoryId: categoria,
          from: '2026-11-01',
          to: '2026-11-30',
        },
      },
      usuario,
    );
    expect(sql().text).toContain('ST_MakeEnvelope(');
    expect(sql().text).not.toContain(categoria);
    expect(sql().values).toEqual(
      expect.arrayContaining([
        -4.5,
        36.6,
        -4.3,
        36.8,
        'reported',
        'high',
        categoria,
        new Date('2026-11-01T00:00:00Z'),
        new Date('2026-12-01T00:00:00Z'),
        3,
      ]),
    );
  });

  it('trunca elementos sin alterar el contenido de los puntos', async () => {
    const item = {
      type: 'point',
      id: usuario.id,
      title: 'Farola apagada',
      status: 'reported',
      priority: 'high',
      categoryId: null,
      latitude: 36.7,
      longitude: -4.4,
      createdAt: '2026-11-30T12:00:00.000Z',
    };
    query.mockResolvedValue([{ item }, { item }, { item }]);
    const resultado = await servicio.consultar(consulta, usuario);
    expect(resultado.items).toEqual([item, item]);
    expect(resultado.truncated).toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('agrupa en servidor antes del límite y conserva cantidades y límites', async () => {
    const item = {
      type: 'cluster',
      id: 'grid:12:-4.4:36.7',
      latitude: 36.7,
      longitude: -4.4,
      count: 30,
      bbox: [-4.41, 36.69, -4.39, 36.71],
    };
    query.mockResolvedValue([{ item }]);
    await expect(
      servicio.consultar({ ...consulta, zoom: 15.9 }, usuario),
    ).resolves.toMatchObject({
      mode: 'clusters',
      items: [item],
      truncated: false,
    });
    expect(sql().text.indexOf('GROUP BY')).toBeLessThan(
      sql().text.indexOf('LIMIT'),
    );
    expect(sql().text).toContain('ST_SnapToGrid');
  });

  it('oculta errores internos de PostgreSQL', async () => {
    query.mockRejectedValue(new Error('connection password=secret'));
    await expect(servicio.consultar(consulta, usuario)).rejects.toEqual(
      new ServiceUnavailableException(
        'No se pudo consultar el mapa de incidencias',
      ),
    );
  });
});
