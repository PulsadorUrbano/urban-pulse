import { BadRequestException } from '@nestjs/common';
import { CandidatosDuplicadosPipe } from '../../../src/incidents/pipes/candidatos-duplicados.pipe.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const codificar = (valor: unknown) =>
  Buffer.from(JSON.stringify(valor)).toString('base64url');

describe('CandidatosDuplicadosPipe', () => {
  const pipe = new CandidatosDuplicadosPipe();

  it('usa 20 elementos por defecto', () => {
    expect(pipe.transform({})).toEqual({ limit: 20 });
  });

  it('acepta límite, incidencia y cursor', () => {
    const cursor = { score: 0.75, childId: ID, principalId: ID };
    expect(
      pipe.transform({
        limit: '100',
        incidentId: ID.toUpperCase(),
        cursor: codificar(cursor),
      }),
    ).toEqual({ limit: 100, incidentId: ID, cursor });
  });

  it.each([
    null,
    [],
    { limit: '0' },
    { limit: '101' },
    { limit: '1.5' },
    { limit: ['1', '2'] },
    { incidentId: '' },
    { incidentId: 'no-es-uuid' },
    { incidentId: [ID] },
    { cursor: '' },
    { cursor: 'no-es-json' },
    { cursor: codificar(null) },
    { cursor: codificar({ score: 2, childId: ID, principalId: ID }) },
    { cursor: codificar({ score: 0.5, childId: ID, principalId: 'otro' }) },
    { otro: '1' },
  ])('rechaza la consulta no válida %j', (consulta) => {
    expect(() => pipe.transform(consulta)).toThrow(BadRequestException);
  });
});
