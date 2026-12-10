import { detectXmlServiceException } from '../../contracts/index.js';

export interface RawGeoJsonFeature {
  readonly type: 'Feature';
  readonly id?: string | number | null;
  readonly geometry: unknown;
  readonly properties?: Record<string, unknown> | null;
}

export interface ParsedFeatureCollection {
  readonly features: readonly unknown[];
}

export function isPlainRecord(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readCleanString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

export function pickCleanString(
  props: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): string | null {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(props, key)) {
      const cleaned = readCleanString(props[key]);
      if (cleaned !== null) {
        return cleaned;
      }
    }
  }
  return null;
}

function sanitizeJsonValue(value: unknown): unknown {
  if (value === null) {
    return null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeJsonValue(item));
  }
  if (isPlainRecord(value)) {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        cleaned[k] = sanitizeJsonValue(v);
      }
    }
    return cleaned;
  }
  return null;
}

export function sanitizeProperties(
  raw: unknown,
): Record<string, unknown> | null {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value !== undefined) {
      cleaned[key] = sanitizeJsonValue(value);
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

export function resolveDataAsOf(lastModified: Date | null, now: Date): Date {
  if (lastModified instanceof Date && !Number.isNaN(lastModified.getTime())) {
    return lastModified;
  }
  return now;
}

/**
 * Valida y parsea un buffer GeoJSON `FeatureCollection` de Malaga,
 * rechazando respuestas vacias, XML `ServiceExceptionReport`, JSON malformado
 * o colecciones sin features para no borrar datos validos previos.
 */
export function parseGeoJsonFeatureCollection(
  buffer: Buffer,
  datasetLabel: string,
): ParsedFeatureCollection {
  if (buffer.length === 0) {
    throw new Error(
      `Respuesta vacia (0 bytes) al procesar el dataset ${datasetLabel}.`,
    );
  }

  const xmlError = detectXmlServiceException(buffer);
  if (xmlError !== null) {
    throw new Error(`Error XML en dataset ${datasetLabel}: ${xmlError}`);
  }

  const rawText = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (rawText.length === 0) {
    throw new Error(
      `Contenido textual vacio al procesar el dataset ${datasetLabel}.`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `JSON malformado o truncado en el dataset ${datasetLabel}: ${detail}`,
    );
  }

  if (!isPlainRecord(parsed) || parsed['type'] !== 'FeatureCollection') {
    throw new Error(
      `Se esperaba un GeoJSON FeatureCollection valido en el dataset ${datasetLabel}.`,
    );
  }

  const features = parsed['features'];
  if (!Array.isArray(features)) {
    throw new Error(
      `El FeatureCollection del dataset ${datasetLabel} no contiene un array 'features' valido.`,
    );
  }

  if (features.length === 0) {
    throw new Error(
      `El FeatureCollection del dataset ${datasetLabel} esta vacio (0 features); se aborta para preservar los datos previos.`,
    );
  }

  return { features };
}
