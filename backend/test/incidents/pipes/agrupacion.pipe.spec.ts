import { BadRequestException } from '@nestjs/common';
import {
  ConsultaHijasPipe,
  SepararIncidenciaPipe,
  UnirIncidenciasPipe,
} from '../../../src/incidents/pipes/agrupacion.pipe.js';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const union = {
  childId: ID,
  expectedVersion: 3,
  expectedChildVersion: 0,
  reason: 'Mismo problema',
};
const separacion = { expectedChildVersion: 1, reason: 'Eran distintas' };

describe('Validación de la agrupación', () => {
  it('normaliza el identificador y el motivo', () => {
    expect(
      new UnirIncidenciasPipe().transform({
        ...union,
        childId: ID.toUpperCase(),
        reason: '  Mismo problema  ',
      }),
    ).toEqual(union);
    expect(new SepararIncidenciaPipe().transform(separacion)).toEqual(
      separacion,
    );
    expect(new ConsultaHijasPipe().transform({})).toEqual({ limit: 20 });
    expect(
      new ConsultaHijasPipe().transform({ limit: '5', cursor: ID }),
    ).toEqual({ limit: 5, cursor: ID });
  });

  it('cuenta los caracteres del motivo por puntos de código', () => {
    const reason = '\u{1F6A7}'.repeat(1000);
    const pipe = new SepararIncidenciaPipe();
    expect(pipe.transform({ ...separacion, reason }).reason).toBe(reason);
    expect(() =>
      pipe.transform({ ...separacion, reason: `${reason}a` }),
    ).toThrow(BadRequestException);
  });

  it.each([
    null,
    [],
    {},
    { ...union, childId: 'otro' },
    { ...union, expectedVersion: -1 },
    { ...union, expectedVersion: 1.5 },
    { ...union, expectedVersion: '3' },
    { ...union, expectedChildVersion: undefined },
    { ...union, reason: '   ' },
    { ...union, reason: 'a\0b' },
    { ...union, actorId: ID },
  ])('rechaza la unión %j', (entrada) => {
    expect(() => new UnirIncidenciasPipe().transform(entrada)).toThrow(
      BadRequestException,
    );
  });

  it.each([{ limit: '0' }, { limit: '101' }, { cursor: 'x' }, { otro: '1' }])(
    'rechaza la consulta de hijas %j',
    (entrada) => {
      expect(() => new ConsultaHijasPipe().transform(entrada)).toThrow(
        BadRequestException,
      );
    },
  );
});
