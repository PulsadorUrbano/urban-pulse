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

  it('lista trabajo del técnico sin bbox ni zoom, ordenado antes de paginar', async () => {
    const tecnico = {
      ...usuario,
      role: 'technician' as const,
      equipoId: usuario.id,
      esTecnico: true,
    };
    const fecha = new Date('2027-01-01T10:00:00.000Z');
    query.mockResolvedValue([
      {
        id: usuario.id,
        title: 'Pendiente alta',
        status: 'assigned',
        priority: 'high',
        createdAt: fecha,
        orden: 0,
      },
      {
        id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        title: 'Resuelta',
        status: 'resolved',
        priority: 'high',
        createdAt: fecha,
        orden: 3,
      },
    ]);
    const pagina = await servicio.consultarTrabajo(
      { limit: 1, order: 'newest' },
      tecnico,
    );
    expect(pagina.items).toEqual([
      {
        id: usuario.id,
        title: 'Pendiente alta',
        status: 'assigned',
        priority: 'high',
        createdAt: fecha.toISOString(),
      },
    ]);
    expect(pagina.nextCursor).not.toBeNull();
    expect(sql().text).toContain('i."technicianId"');
    expect(sql().text).toContain('i."teamId"');
    expect(sql().text).toContain('ORDER BY orden, "createdAt" DESC, id LIMIT');
    expect(sql().text).not.toContain('ST_MakeEnvelope');
    expect(sql().text).toContain("WHEN 'high' THEN 0");
    const cursor = JSON.parse(
      Buffer.from(pagina.nextCursor!, 'base64url').toString('utf8'),
    );
    expect(cursor.ordenTrabajo).toBe(0);
    query.mockClear().mockResolvedValue([]);
    await servicio.consultarTrabajo(
      { limit: 1, order: 'newest', cursor },
      tecnico,
    );
    expect(sql().text).toContain('orden >');
  });

  it('deniega trabajo al analista y al técnico sin equipo', async () => {
    for (const actor of [
      { ...usuario, role: 'analyst' as const },
      { ...usuario, role: 'technician' as const, esTecnico: true },
    ]) {
      await expect(
        servicio.consultarTrabajo({ limit: 10 }, actor),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('calcula la prioridad máxima de los miembros del grupo en el servidor', async () => {
    await servicio.consultar({ ...consulta, zoom: 12 }, usuario);
    expect(sql().text).toContain("bool_or(priority = 'high')");
    expect(sql().text).toContain("bool_or(priority = 'medium')");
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
    { role: 'civic', ciudadanoId: '' },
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
      await servicio.consultar(consulta, {
        ...usuario,
        role,
        ...datos,
        ciudadanoId: usuario.id,
      });
      expect(sql().text).toContain(`i."${columna}" = $`);
      expect(sql().values).toContain('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
      if (role === 'technician') expect(sql().values).toContain(usuario.id);
    },
  );

  it.each([12, 16])(
    'permite a ciudadanos distintos consultar el mismo mapa global con zoom %s',
    async (zoom) => {
      const otroCiudadano = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const otraIncidencia = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      // Los autores no forman parte del recurso público. La ausencia de ámbito
      // por autor se comprueba en el SQL, no se simula ejecutando PostgreSQL.
      const items =
        zoom < 16
          ? [
              {
                type: 'cluster',
                id: 'grid:12:-4.4:36.7',
                count: 2,
                latitude: 36.7,
                longitude: -4.4,
                bbox: [-4.41, 36.69, -4.39, 36.71],
              },
            ]
          : [usuario.id, otraIncidencia].map((id) => ({
              type: 'point',
              id,
              title: 'Farola apagada',
              status: 'reported',
              priority: 'low',
              categoryId: null,
              latitude: 36.7,
              longitude: -4.4,
              createdAt: '2026-12-04T10:00:00.000Z',
            }));
      query.mockResolvedValue(items.map((item) => ({ item })));
      for (const ciudadanoId of [usuario.id, otroCiudadano]) {
        await expect(
          servicio.consultar(
            { ...consulta, zoom },
            { ...usuario, role: 'civic', ciudadanoId },
          ),
        ).resolves.toEqual({
          mode: zoom < 16 ? 'clusters' : 'points',
          items,
          limit: 2,
          truncated: false,
        });
      }
      const consultas = query.mock.calls.map(
        ([sentencia]) => sentencia as Prisma.Sql,
      );
      expect(consultas[0].text).toBe(consultas[1].text);
      expect(consultas[0].values).toEqual(consultas[1].values);
      expect(consultas[0].text).toContain('WHERE TRUE AND');
      expect(consultas[0].text).not.toContain('"civicId"');
      expect(consultas[0].values).not.toContain(usuario.id);
      expect(consultas[0].values).not.toContain(otroCiudadano);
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

  it.each([12, 16])(
    'filtra estados, categorías y el instante exacto antes de agrupar o limitar con zoom %s',
    async (zoom) => {
      const categorias = [
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      ];
      const referencia = new Date('2026-12-04T15:30:00.123Z');
      const corte = new Date(referencia.getTime() - 7 * 86400000);
      await servicio.consultar(
        {
          ...consulta,
          zoom,
          statuses: ['reported', 'reopened'],
          categoryIds: categorias,
          since: corte.toISOString(),
          filtros: { priority: 'high', to: '2026-12-04' },
        },
        usuario,
      );
      const texto = sql().text.replace(/\s+/g, ' ');
      expect(texto).toMatch(
        /i.status IN \(\$\d+::"IncidentStatus",\$\d+::"IncidentStatus"\)/,
      );
      expect(texto).toMatch(/i\."categoryId" IN \(\$\d+::uuid,\$\d+::uuid\)/);
      expect(texto).toMatch(/i\."createdAt" >= \$\d+/);
      expect(sql().values).toEqual(
        expect.arrayContaining([
          'reported',
          'reopened',
          ...categorias,
          corte,
          'high',
          new Date('2026-12-05T00:00:00.000Z'),
          consulta.limit + 1,
        ]),
      );
      expect(sql().values).not.toContainEqual(
        new Date('2026-11-27T00:00:00.000Z'),
      );
      for (const columna of [
        'i.status IN',
        'i."categoryId" IN',
        'i."createdAt" >=',
      ]) {
        expect(texto.indexOf(columna)).toBeLessThan(texto.indexOf('LIMIT'));
        if (zoom < 16)
          expect(texto.indexOf(columna)).toBeLessThan(
            texto.indexOf('GROUP BY'),
          );
      }
      expect(texto).toMatch(/WHERE TRUE AND .* AND .* AND /);
      expect(texto).not.toContain(categorias[0]);
      expect(texto).not.toContain('reported');
      expect(texto).not.toContain(corte.toISOString());
    },
  );

  it('mantiene todos los estados y categorías cuando no se envían los filtros opcionales', async () => {
    await servicio.consultar(consulta, usuario);
    expect(sql().text).not.toMatch(/i\.status (?:=|IN)/);
    expect(sql().text).not.toMatch(/i\."categoryId" (?:=|IN)/);
    expect(sql().text).not.toContain('i."createdAt" >=');
    expect(sql().text).not.toContain('NOT IN');
    // Los campos privados no se añaden a la proyección pública.
    for (const campo of [
      'civicId',
      'description',
      'address',
      'images',
      'technicianId',
    ]) {
      expect(sql().text).not.toContain(`'${campo}'`);
    }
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
