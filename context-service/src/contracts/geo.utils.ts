import { createHash } from 'node:crypto';
import { MALAGA_FALLBACK_BBOX } from './context-api.contracts.js';

export type Position2D = [number, number];

export interface GeoJsonPoint2D {
  readonly type: 'Point';
  readonly coordinates: Position2D;
}

export interface GeoJsonLineString2D {
  readonly type: 'LineString';
  readonly coordinates: Position2D[];
}

export interface GeoJsonPolygon2D {
  readonly type: 'Polygon';
  readonly coordinates: Position2D[][];
}

export interface GeoJsonMultiPoint2D {
  readonly type: 'MultiPoint';
  readonly coordinates: Position2D[];
}

export interface GeoJsonMultiLineString2D {
  readonly type: 'MultiLineString';
  readonly coordinates: Position2D[][];
}

export interface GeoJsonMultiPolygon2D {
  readonly type: 'MultiPolygon';
  readonly coordinates: Position2D[][][];
}

export type GeoJsonGeometry2D =
  | GeoJsonPoint2D
  | GeoJsonLineString2D
  | GeoJsonPolygon2D
  | GeoJsonMultiPoint2D
  | GeoJsonMultiLineString2D
  | GeoJsonMultiPolygon2D;

export function computeSha256(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

export function isWithinMalagaFallbackBbox(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= MALAGA_FALLBACK_BBOX.minLat &&
    lat <= MALAGA_FALLBACK_BBOX.maxLat &&
    lon >= MALAGA_FALLBACK_BBOX.minLon &&
    lon <= MALAGA_FALLBACK_BBOX.maxLon
  );
}

export function toPosition2D(value: unknown): Position2D {
  if (!Array.isArray(value) || value.length < 2) {
    throw new Error('Coordenada GeoJSON invalida: se esperan al menos [lon, lat].');
  }
  const lon = Number(value[0]);
  const lat = Number(value[1]);
  if (
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    lon < -180 ||
    lon > 180 ||
    lat < -90 ||
    lat > 90
  ) {
    throw new Error(`Coordenada fuera de rango WGS84: [${String(value[0])}, ${String(value[1])}].`);
  }
  return [lon, lat];
}

function toPositionArray2D(value: unknown): Position2D[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Secuencia de coordenadas GeoJSON vacia o invalida.');
  }
  return value.map((item) => toPosition2D(item));
}

function toRingArray2D(value: unknown): Position2D[][] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error('Lista de anillos GeoJSON vacia o invalida.');
  }
  return value.map((ring) => {
    const coords = toPositionArray2D(ring);
    if (coords.length < 4) {
      throw new Error('Un anillo de poligono debe tener al menos 4 posiciones.');
    }
    return coords;
  });
}

export function normalizeGeometryTo2D(geometry: unknown): GeoJsonGeometry2D {
  if (typeof geometry !== 'object' || geometry === null) {
    throw new Error('Geometria GeoJSON ausente o invalida.');
  }
  const raw = geometry as { type?: unknown; coordinates?: unknown };
  switch (raw.type) {
    case 'Point':
      return { type: 'Point', coordinates: toPosition2D(raw.coordinates) };
    case 'LineString':
      return {
        type: 'LineString',
        coordinates: toPositionArray2D(raw.coordinates),
      };
    case 'Polygon':
      return {
        type: 'Polygon',
        coordinates: toRingArray2D(raw.coordinates),
      };
    case 'MultiPoint':
      return {
        type: 'MultiPoint',
        coordinates: toPositionArray2D(raw.coordinates),
      };
    case 'MultiLineString': {
      if (!Array.isArray(raw.coordinates) || raw.coordinates.length === 0) {
        throw new Error('MultiLineString sin lineas validas.');
      }
      return {
        type: 'MultiLineString',
        coordinates: raw.coordinates.map((line) => toPositionArray2D(line)),
      };
    }
    case 'MultiPolygon': {
      if (!Array.isArray(raw.coordinates) || raw.coordinates.length === 0) {
        throw new Error('MultiPolygon sin poligonos validos.');
      }
      return {
        type: 'MultiPolygon',
        coordinates: raw.coordinates.map((poly) => toRingArray2D(poly)),
      };
    }
    default:
      throw new Error(`Tipo de geometria GeoJSON no soportado: ${String(raw.type)}.`);
  }
}

export function normalizeToMultiPolygon2D(
  geometry: unknown,
): GeoJsonMultiPolygon2D {
  const normalized = normalizeGeometryTo2D(geometry);
  if (normalized.type === 'MultiPolygon') {
    return normalized;
  }
  if (normalized.type === 'Polygon') {
    return {
      type: 'MultiPolygon',
      coordinates: [normalized.coordinates],
    };
  }
  throw new Error(
    `Se esperaba Polygon o MultiPolygon y se recibio ${normalized.type}.`,
  );
}

/**
 * Detecta respuestas XML de error OGC (`ServiceExceptionReport`) devueltas por
 * servidores WFS/GeoServer con codigo HTTP 200.
 */
export function detectXmlServiceException(buffer: Buffer): string | null {
  const head = buffer.subarray(0, Math.min(buffer.length, 2048)).toString('utf8').trimStart();
  if (!head.startsWith('<')) {
    return null;
  }
  if (/ServiceExceptionReport|ServiceException|ows:ExceptionReport/i.test(head)) {
    const match = head.match(
      /<(?:ows:)?(?:ServiceException|ExceptionText)[^>]*>([\s\S]*?)<\/(?:ows:)?(?:ServiceException|ExceptionText)>/i,
    );
    const detail = match?.[1]?.replace(/\s+/g, ' ').trim();
    return detail && detail.length > 0
      ? `ServiceExceptionReport del portal: ${detail}`
      : 'ServiceExceptionReport XML devuelto por el portal externo.';
  }
  return null;
}

const MADRID_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function getMadridOffsetMs(utcDate: Date): number {
  const parts = MADRID_FORMATTER.formatToParts(utcDate);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const asUtc = Date.UTC(
    map['year'] ?? 1970,
    (map['month'] ?? 1) - 1,
    map['day'] ?? 1,
    map['hour'] ?? 0,
    map['minute'] ?? 0,
    map['second'] ?? 0,
  );
  return asUtc - utcDate.getTime();
}

function madridWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): Date {
  const wallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const offset1 = getMadridOffsetMs(new Date(wallUtcMs));
  const candidate = new Date(wallUtcMs - offset1);
  const offset2 = getMadridOffsetMs(candidate);
  return new Date(wallUtcMs - offset2);
}

/**
 * Convierte fechas en formato local espanol (`DD/MM/YYYY[ H:mm[:ss]]`) o ISO-8601
 * a instante UTC (`Date`). Devuelve `null` si el valor es vacio o invalido.
 */
export function parseSpanishLocalDateTimeToUtc(
  value: string | null | undefined,
): Date | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const esMatch = trimmed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
  );
  if (esMatch) {
    const day = Number(esMatch[1]);
    const month = Number(esMatch[2]);
    const year = Number(esMatch[3]);
    const hour = esMatch[4] !== undefined ? Number(esMatch[4]) : 0;
    const minute = esMatch[5] !== undefined ? Number(esMatch[5]) : 0;
    const second = esMatch[6] !== undefined ? Number(esMatch[6]) : 0;

    if (
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }

    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }

    return madridWallClockToUtc(year, month, day, hour, minute, second);
  }

  // ISO-8601 sin zona horaria (ej. AEMET `2026-12-06T10:00:00` en hora local o UTC segun sufijo)
  const isoLocalMatch = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/,
  );
  if (isoLocalMatch) {
    const year = Number(isoLocalMatch[1]);
    const month = Number(isoLocalMatch[2]);
    const day = Number(isoLocalMatch[3]);
    const hour = Number(isoLocalMatch[4]);
    const minute = Number(isoLocalMatch[5]);
    const second = isoLocalMatch[6] !== undefined ? Number(isoLocalMatch[6]) : 0;
    return madridWallClockToUtc(year, month, day, hour, minute, second);
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
