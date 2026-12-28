import {
  detectXmlServiceException,
  normalizeToMultiPolygon2D,
  parseSpanishLocalDateTimeToUtc,
  type GeoJsonMultiPolygon2D,
} from '../../contracts/index.js';

export interface NormalizedNeighbourhood {
  readonly code: string;
  readonly name: string;
  readonly districtCode: string | null;
  readonly districtName: string | null;
  readonly geometry: GeoJsonMultiPolygon2D;
}

export interface NeighbourhoodNormalizationResult {
  readonly items: readonly NormalizedNeighbourhood[];
  readonly recordsRead: number;
  readonly dataAsOf: Date;
}

export interface NormalizeNeighbourhoodsOptions {
  readonly lastModified?: Date | null;
  readonly now: Date;
}

interface MutableNeighbourhood {
  readonly code: string;
  readonly name: string;
  districtCode: string | null;
  districtName: string | null;
  polygons: GeoJsonMultiPolygon2D['coordinates'];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function readProperty(
  props: Record<string, unknown>,
  candidates: readonly string[],
): unknown {
  for (const key of candidates) {
    if (key in props && props[key] !== undefined && props[key] !== null) {
      return props[key];
    }
  }

  const normalizedMap = new Map<string, unknown>();
  for (const [key, val] of Object.entries(props)) {
    if (val !== undefined && val !== null) {
      normalizedMap.set(key.trim().toUpperCase(), val);
    }
  }

  for (const key of candidates) {
    const found = normalizedMap.get(key.toUpperCase());
    if (found !== undefined) {
      return found;
    }
  }

  return undefined;
}

function toTrimmedCode(value: unknown): string | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : null;
  }
  if (typeof value === 'string') {
    const trimmed = collapseWhitespace(value);
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

function toNormalizedText(value: unknown): string | null {
  if (typeof value === 'string') {
    const normalized = collapseWhitespace(value);
    return normalized.length > 0 ? normalized : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function isValidDate(value: Date | null | undefined): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function resolveDataAsOf(
  root: Record<string, unknown>,
  options: NormalizeNeighbourhoodsOptions,
): Date {
  if (isValidDate(options.lastModified)) {
    return options.lastModified;
  }

  const rawTimeStamp = readProperty(root, ['timeStamp', 'timestamp']);
  if (typeof rawTimeStamp === 'string') {
    const parsed = parseSpanishLocalDateTimeToUtc(rawTimeStamp);
    if (parsed !== null) {
      return parsed;
    }
  }

  return options.now;
}

/**
 * Parsea y normaliza el GeoJSON de cartografia de barrios de Malaga.
 * - Rechaza respuestas XML de error OGC (`ServiceExceptionReport`), JSON truncado
 *   o payloads que no sean `FeatureCollection` con al menos un barrio valido.
 * - Convierte geometrias Polygon/MultiPolygon 3D en MultiPolygon 2D WGS84.
 * - Fusiona poligonos si existe mas de una entidad con el mismo codigo de barrio.
 */
export function normalizeMalagaNeighbourhoodsGeoJson(
  buffer: Buffer,
  options: NormalizeNeighbourhoodsOptions,
): NeighbourhoodNormalizationResult {
  const xmlError = detectXmlServiceException(buffer);
  if (xmlError !== null) {
    throw new Error(xmlError);
  }

  let rawText = buffer.toString('utf8');
  if (rawText.startsWith('\uFEFF')) {
    rawText = rawText.slice(1);
  }
  const trimmedText = rawText.trim();
  if (trimmedText.length === 0) {
    throw new Error('El payload GeoJSON de barrios esta vacio.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmedText);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Payload GeoJSON de barrios corrupto o truncado: ${detail}`,
    );
  }

  if (
    !isPlainRecord(parsed) ||
    parsed['type'] !== 'FeatureCollection' ||
    !Array.isArray(parsed['features'])
  ) {
    throw new Error(
      'Se esperaba un GeoJSON FeatureCollection valido para la cartografia de barrios.',
    );
  }

  const features: readonly unknown[] = parsed['features'];
  const recordsRead = features.length;
  if (recordsRead === 0) {
    throw new Error(
      'La coleccion GeoJSON de barrios no contiene entidades para ingestar.',
    );
  }

  const dataAsOf = resolveDataAsOf(parsed, options);
  const byCode = new Map<string, MutableNeighbourhood>();

  for (const feature of features) {
    if (!isPlainRecord(feature)) {
      continue;
    }

    const props = isPlainRecord(feature['properties'])
      ? feature['properties']
      : null;
    if (props === null) {
      continue;
    }

    const code = toTrimmedCode(readProperty(props, ['NUMBARRIO', 'ID_BARRIO']));
    const name = toNormalizedText(
      readProperty(props, ['NOMBARRIO', 'NOMCOMUNBAR', 'NOMBRE']),
    );
    if (code === null || name === null) {
      continue;
    }

    let geometry: GeoJsonMultiPolygon2D;
    try {
      geometry = normalizeToMultiPolygon2D(feature['geometry']);
    } catch {
      continue;
    }

    const districtCode = toTrimmedCode(
      readProperty(props, ['NUMDIST', 'COD_DIST', 'CODDIST', 'ID_DISTRITO']),
    );
    const districtName = toNormalizedText(
      readProperty(props, ['NOMDIST', 'DISTRITO', 'NOM_DIST']),
    );

    const existing = byCode.get(code);
    if (existing !== undefined) {
      existing.polygons = [...existing.polygons, ...geometry.coordinates];
      if (existing.districtCode === null && districtCode !== null) {
        existing.districtCode = districtCode;
      }
      if (existing.districtName === null && districtName !== null) {
        existing.districtName = districtName;
      }
    } else {
      byCode.set(code, {
        code,
        name,
        districtCode,
        districtName,
        polygons: [...geometry.coordinates],
      });
    }
  }

  if (byCode.size === 0) {
    throw new Error(
      'No se encontraron barrios validos con codigo, nombre y geometria poligonal en el GeoJSON.',
    );
  }

  const items: NormalizedNeighbourhood[] = [];
  for (const entry of byCode.values()) {
    items.push({
      code: entry.code,
      name: entry.name,
      districtCode: entry.districtCode,
      districtName: entry.districtName,
      geometry: {
        type: 'MultiPolygon',
        coordinates: entry.polygons,
      },
    });
  }

  return {
    items,
    recordsRead,
    dataAsOf,
  };
}
