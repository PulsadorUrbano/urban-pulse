import { AEMET_DEFAULTS } from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';

export interface NormalizedWeatherObservation {
  readonly stationId: string;
  readonly stationName: string | null;
  readonly observedAt: Date;
  readonly temperatureC: number | null;
  readonly minTemperatureC: number | null;
  readonly maxTemperatureC: number | null;
  readonly humidityPct: number | null;
  readonly precipitationMm: number | null;
  readonly windSpeedKmh: number | null;
  readonly windGustKmh: number | null;
  readonly windDirectionDeg: number | null;
  readonly pressureHpa: number | null;
  readonly rawPayload: Prisma.InputJsonObject;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptionalString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readOptionalNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().replace(',', '.');
    if (normalized.length === 0) {
      return null;
    }
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Convierte velocidad de viento de m/s (formato de observacion AEMET) a km/h con 1 decimal.
 */
export function metersPerSecondToKmh(value: number | null): number | null {
  if (value === null) {
    return null;
  }
  return Math.round(value * 3.6 * 10) / 10;
}

/**
 * Parsea la marca temporal `fint` de observacion convencional AEMET (UTC ISO-8601).
 */
export function parseObservationUtcTimestamp(value: unknown): Date | null {
  const raw = readOptionalString(value);
  if (raw === null) {
    return null;
  }

  let normalized = raw.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  if (
    /^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(normalized)
  ) {
    normalized = `${normalized.replace(' ', 'T')}Z`;
  }

  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toInputJsonObject(
  record: Record<string, unknown>,
): Prisma.InputJsonObject {
  return JSON.parse(JSON.stringify(record)) as Prisma.InputJsonObject;
}

/**
 * Normaliza el array JSON de observacion convencional de AEMET OpenData.
 * Descarta filas sin marca temporal valida y deduplica por `(stationId, observedAt)`.
 */
export function parseAemetObservations(
  jsonText: string,
  defaultStationId: string = AEMET_DEFAULTS.STATION_ID,
): readonly NormalizedWeatherObservation[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(
      'El payload de observacion AEMET no contiene un JSON valido.',
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error(
      'Se esperaba un array JSON en la respuesta de observacion AEMET.',
    );
  }

  const deduplicated = new Map<string, NormalizedWeatherObservation>();

  for (const item of parsed) {
    if (!isPlainRecord(item)) {
      continue;
    }

    const observedAt = parseObservationUtcTimestamp(item['fint']);
    if (observedAt === null) {
      continue;
    }

    const stationId = readOptionalString(item['idema']) ?? defaultStationId;
    const stationName = readOptionalString(item['ubi']);
    const windSpeedMs = readOptionalNumber(item['vv']);
    const windGustMs = readOptionalNumber(item['vmax']);

    const normalized: NormalizedWeatherObservation = {
      stationId,
      stationName,
      observedAt,
      temperatureC: readOptionalNumber(item['ta']),
      minTemperatureC: readOptionalNumber(item['tamin']),
      maxTemperatureC: readOptionalNumber(item['tamax']),
      humidityPct: readOptionalNumber(item['hr']),
      precipitationMm: readOptionalNumber(item['prec']),
      windSpeedKmh: metersPerSecondToKmh(windSpeedMs),
      windGustKmh: metersPerSecondToKmh(windGustMs),
      windDirectionDeg: readOptionalNumber(item['dv']),
      pressureHpa: readOptionalNumber(item['pres']),
      rawPayload: toInputJsonObject(item),
    };

    deduplicated.set(`${stationId}::${observedAt.toISOString()}`, normalized);
  }

  return [...deduplicated.values()].sort(
    (a, b) => a.observedAt.getTime() - b.observedAt.getTime(),
  );
}
