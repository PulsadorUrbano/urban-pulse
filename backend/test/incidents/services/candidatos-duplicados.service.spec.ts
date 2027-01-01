import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../../../src/generated/prisma/client.js';
import { CandidatosDuplicadosPipe } from '../../../src/incidents/pipes/candidatos-duplicados.pipe.js';
import { CandidatosDuplicadosService } from '../../../src/incidents/services/candidatos-duplicados.service.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';

// Las reglas de la consulta SQL se comprueban con PostgreSQL real en verify:candidatos.
describe('CandidatosDuplicadosService', () => {
  const query = vi.fn();
  const crear = (variables: Record<string, string> = {}) =>
    new CandidatosDuplicadosService(
      { $queryRaw: query } as unknown as PrismaService,
      new ConfigService(variables),
    );
  const fila = (n: number) => ({
    item: {
      score: 1 - n / 10,
      child: { id: `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${n}` },
      principal: { id: `bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb${n}` },
    },
  });
  const sql = () => query.mock.calls[0][0] as Prisma.Sql;

  beforeEach(() => {
    query.mockReset().mockResolvedValue([]);
  });

  it('devuelve una página vacía sin cursor', async () => {
    await expect(crear().consultar({ limit: 20 })).resolves.toEqual({
      items: [],
      limit: 20,
      nextCursor: null,
    });
  });

  it('genera un cursor que acepta la siguiente petición', async () => {
    query.mockResolvedValue([fila(1), fila(2), fila(3)]);
    const pagina = await crear().consultar({ limit: 2 });

    expect(pagina.items).toHaveLength(2);
    expect(
      new CandidatosDuplicadosPipe().transform({ cursor: pagina.nextCursor })
        .cursor,
    ).toEqual({
      score: 0.8,
      childId: fila(2).item.child.id,
      principalId: fila(2).item.principal.id,
    });
  });

  it('envía los datos de la petición como parámetros', async () => {
    const incidentId = fila(1).item.child.id;
    await crear().consultar({ limit: 20, incidentId });

    expect(sql().values).toContain(incidentId);
    expect(sql().text).not.toContain(incidentId);
  });

  it('aplica los umbrales configurados', async () => {
    await crear({
      DUPLICATES_MAX_DISTANCE_M: '250',
      DUPLICATES_MAX_DAYS: '14',
      DUPLICATES_MIN_SCORE: '0.65',
    }).consultar({ limit: 20 });

    expect(sql().values).toEqual(expect.arrayContaining([250, 14, 0.65]));
  });

  it.each(['0', '-5', '1001', 'cien'])(
    'impide arrancar con la distancia %s',
    (valor) => {
      expect(() => crear({ DUPLICATES_MAX_DISTANCE_M: valor })).toThrow(
        'DUPLICATES_MAX_DISTANCE_M',
      );
    },
  );

  it('no expone el error de la base de datos', async () => {
    query.mockRejectedValue(new Error('detalle interno'));
    const consulta = crear().consultar({ limit: 20 });

    await expect(consulta).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(consulta).rejects.not.toThrow('detalle interno');
  });
});
