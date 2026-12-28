import { describe, expect, it } from 'vitest';
import {
  computeSha256,
  computeSourceStaleness,
  detectXmlServiceException,
  isWithinMalagaFallbackBbox,
  normalizeGeometryTo2D,
  normalizeToMultiPolygon2D,
  parseSpanishLocalDateTimeToUtc,
} from '../../src/contracts/index.js';

describe('Contratos compartidos y utilidades geo', () => {
  describe('computeSourceStaleness', () => {
    const now = new Date('2026-12-06T12:00:00.000Z');

    it('marca stale=true si nunca hubo una ejecucion exitosa', () => {
      expect(
        computeSourceStaleness(
          {
            lastStatus: null,
            lastSuccessAt: null,
            refreshIntervalSeconds: 3600,
          },
          now,
        ),
      ).toBe(true);
    });

    it('marca stale=true si la ultima ejecucion fallo aunque exista exito previo', () => {
      expect(
        computeSourceStaleness(
          {
            lastStatus: 'failed',
            lastSuccessAt: new Date('2026-12-06T11:30:00.000Z'),
            refreshIntervalSeconds: 3600,
          },
          now,
        ),
      ).toBe(true);
    });

    it('marca stale=false para fuentes manuales con exito previo', () => {
      expect(
        computeSourceStaleness(
          {
            lastStatus: 'success',
            lastSuccessAt: new Date('2025-01-01T00:00:00.000Z'),
            refreshIntervalSeconds: null,
          },
          now,
        ),
      ).toBe(false);
    });

    it('marca stale=true si supera 2x el intervalo de refresco', () => {
      expect(
        computeSourceStaleness(
          {
            lastStatus: 'success',
            lastSuccessAt: new Date('2026-12-06T09:59:59.000Z'),
            refreshIntervalSeconds: 3600,
          },
          now,
        ),
      ).toBe(true);

      expect(
        computeSourceStaleness(
          {
            lastStatus: 'success',
            lastSuccessAt: new Date('2026-12-06T10:00:01.000Z'),
            refreshIntervalSeconds: 3600,
          },
          now,
        ),
      ).toBe(false);
    });
  });

  describe('normalizeGeometryTo2D y normalizeToMultiPolygon2D', () => {
    it('recorta la coordenada Z en Point y convierte Polygon 3D en MultiPolygon 2D', () => {
      const point = normalizeGeometryTo2D({
        type: 'Point',
        coordinates: [-4.39951767, 36.72377581, 4065143.42821068],
      });
      expect(point).toEqual({
        type: 'Point',
        coordinates: [-4.39951767, 36.72377581],
      });

      const multi = normalizeToMultiPolygon2D({
        type: 'Polygon',
        coordinates: [
          [
            [-4.45, 36.7, 0.001],
            [-4.4, 36.7, 0.001],
            [-4.4, 36.75, 0.001],
            [-4.45, 36.7, 0.001],
          ],
        ],
      });
      expect(multi.type).toBe('MultiPolygon');
      expect(multi.coordinates[0][0][0]).toEqual([-4.45, 36.7]);
    });

    it('rechaza coordenadas fuera de rango WGS84', () => {
      expect(() =>
        normalizeGeometryTo2D({
          type: 'Point',
          coordinates: [370000, 4065000],
        }),
      ).toThrow();
    });
  });

  describe('detectXmlServiceException', () => {
    it('detecta ServiceExceptionReport de GeoServer', () => {
      const xml = Buffer.from(
        '<?xml version="1.0" ?><ServiceExceptionReport version="1.2.0"><ServiceException code="InvalidParameterValue">Feature type DatosAbiertos:da_rsu unknown</ServiceException></ServiceExceptionReport>',
        'utf8',
      );
      expect(detectXmlServiceException(xml)).toContain(
        'Feature type DatosAbiertos:da_rsu unknown',
      );
    });

    it('devuelve null para GeoJSON valido', () => {
      expect(
        detectXmlServiceException(
          Buffer.from('{"type":"FeatureCollection","features":[]}', 'utf8'),
        ),
      ).toBeNull();
    });
  });

  describe('parseSpanishLocalDateTimeToUtc', () => {
    it('convierte fechas DD/MM/YYYY H:mm en horario de invierno (CET +01:00) y verano (CEST +02:00)', () => {
      const winter = parseSpanishLocalDateTimeToUtc('29/10/2025 9:30');
      expect(winter?.toISOString()).toBe('2025-10-29T08:30:00.000Z');

      const summer = parseSpanishLocalDateTimeToUtc('15/07/2026 18:00');
      expect(summer?.toISOString()).toBe('2026-07-15T16:00:00.000Z');
    });

    it('devuelve null para fechas vacias o invalidas', () => {
      expect(parseSpanishLocalDateTimeToUtc('')).toBeNull();
      expect(parseSpanishLocalDateTimeToUtc('31/02/2026 10:00')).toBeNull();
    });
  });

  describe('utilidades auxiliares', () => {
    it('valida bounding box de Malaga y hash sha256', () => {
      expect(isWithinMalagaFallbackBbox(36.7213, -4.4214)).toBe(true);
      expect(isWithinMalagaFallbackBbox(40.4168, -3.7038)).toBe(false);
      expect(computeSha256('urban-pulse')).toHaveLength(64);
    });
  });
});
