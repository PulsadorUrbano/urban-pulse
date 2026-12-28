import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parseAndValidateContextQuery } from '../../src/context/context-query.validator.js';
import { CONTEXT_QUERY_DEFAULTS } from '../../src/contracts/context-api.contracts.js';

describe('parseAndValidateContextQuery', () => {
  const fixedNow = new Date('2026-12-06T10:00:00.000Z');

  it('parsea correctamente todos los parametros validos incluyendo espacios', () => {
    const result = parseAndValidateContextQuery(
      {
        lat: ' 36.7213 ',
        lon: ' -4.4214 ',
        at: '2026-12-06T09:30:00+01:00',
        radius: '500',
      },
      fixedNow,
    );

    expect(result.lat).toBe(36.7213);
    expect(result.lon).toBe(-4.4214);
    expect(result.at.toISOString()).toBe('2026-12-06T08:30:00.000Z');
    expect(result.radius).toBe(500);
  });

  it('aplica los valores por defecto cuando faltan at y radius', () => {
    const result = parseAndValidateContextQuery(
      {
        lat: '36.7213',
        lon: '-4.4214',
      },
      fixedNow,
    );

    expect(result.lat).toBe(36.7213);
    expect(result.lon).toBe(-4.4214);
    expect(result.at).toBe(fixedNow);
    expect(result.radius).toBe(CONTEXT_QUERY_DEFAULTS.DEFAULT_RADIUS_METERS);
  });

  it('acepta los valores limite validos de lat, lon y radius', () => {
    const minResult = parseAndValidateContextQuery(
      {
        lat: '-90',
        lon: '-180',
        radius: String(CONTEXT_QUERY_DEFAULTS.MIN_RADIUS_METERS),
      },
      fixedNow,
    );
    expect(minResult.lat).toBe(-90);
    expect(minResult.lon).toBe(-180);
    expect(minResult.radius).toBe(CONTEXT_QUERY_DEFAULTS.MIN_RADIUS_METERS);

    const maxResult = parseAndValidateContextQuery(
      {
        lat: '90',
        lon: '180',
        radius: String(CONTEXT_QUERY_DEFAULTS.MAX_RADIUS_METERS),
      },
      fixedNow,
    );
    expect(maxResult.lat).toBe(90);
    expect(maxResult.lon).toBe(180);
    expect(maxResult.radius).toBe(CONTEXT_QUERY_DEFAULTS.MAX_RADIUS_METERS);
  });

  it('rechaza con 400 cuando falta lat o es invalida', () => {
    const invalidLatCases = [undefined, '', '   ', 'abc', 'NaN', 'Infinity', '-90.1', '90.1'];

    for (const lat of invalidLatCases) {
      expect(() =>
        parseAndValidateContextQuery({ lat, lon: '-4.4214' }, fixedNow),
      ).toThrow(BadRequestException);
    }
  });

  it('rechaza con 400 cuando falta lon o es invalida', () => {
    const invalidLonCases = [undefined, '', '   ', 'xyz', 'NaN', '-Infinity', '-180.1', '180.1'];

    for (const lon of invalidLonCases) {
      expect(() =>
        parseAndValidateContextQuery({ lat: '36.7213', lon }, fixedNow),
      ).toThrow(BadRequestException);
    }
  });

  it('rechaza con 400 cuando at no es una fecha ISO-8601 valida', () => {
    const invalidAtCases = ['', '   ', 'fecha-invalida', '2026-13-45T99:00:00Z'];

    for (const at of invalidAtCases) {
      expect(() =>
        parseAndValidateContextQuery(
          { lat: '36.7213', lon: '-4.4214', at },
          fixedNow,
        ),
      ).toThrow(BadRequestException);
    }
  });

  it('rechaza con 400 cuando radius esta fuera de rango o no es numerico', () => {
    const invalidRadiusCases = ['', '   ', 'cerca', 'NaN', 'Infinity', '9.9', '2000.1', '-50'];

    for (const radius of invalidRadiusCases) {
      expect(() =>
        parseAndValidateContextQuery(
          { lat: '36.7213', lon: '-4.4214', radius },
          fixedNow,
        ),
      ).toThrow(BadRequestException);
    }
  });
});
