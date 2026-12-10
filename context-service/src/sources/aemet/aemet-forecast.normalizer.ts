import {
  AEMET_DEFAULTS,
  parseSpanishLocalDateTimeToUtc,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';

const ONE_HOUR_MS = 60 * 60 * 1000;

export interface NormalizedWeatherForecast {
  readonly municipalityCode: string;
  readonly municipalityName: string | null;
  readonly issuedAt: Date;
  readonly validFrom: Date;
  readonly validTo: Date;
  readonly temperatureC: number | null;
  readonly feelsLikeC: number | null;
  readonly humidityPct: number | null;
  readonly precipitationMm: number | null;
  readonly precipitationProbPct: number | null;
  readonly windSpeedKmh: number | null;
  readonly windDirection: string | null;
  readonly skyStateCode: string | null;
  readonly skyStateDescription: string | null;
  readonly rawPayload: Prisma.InputJsonObject;
}

interface HourlyWindValue {
  readonly speedKmh: number | null;
  readonly direction: string | null;
}

interface HourlySkyStateValue {
  readonly code: string | null;
  readonly description: string | null;
}

interface ProbabilityRangeEntry {
  readonly startHour: number;
  readonly endHour: number;
  readonly value: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readOptionalString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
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

function readPrecipitationMm(value: unknown): number | null {
  if (typeof value === 'string' && value.trim().toLowerCase() === 'ip') {
    // "Ip" = precipitacion inapreciable en la codificacion de AEMET (< 0.1 mm)
    return 0;
  }
  return readOptionalNumber(value);
}

function readHourPeriodo(value: unknown): string | null {
  const raw = readOptionalString(value);
  if (raw === null || !/^\d{2}$/.test(raw)) {
    return null;
  }
  const hour = Number(raw);
  return hour >= 0 && hour <= 23 ? raw : null;
}

function extractFirstString(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const str = readOptionalString(entry);
      if (str !== null) {
        return str;
      }
    }
    return null;
  }
  return readOptionalString(value);
}

function extractFirstNumber(value: unknown): number | null {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const num = readOptionalNumber(entry);
      if (num !== null) {
        return num;
      }
    }
    return null;
  }
  return readOptionalNumber(value);
}

function extractDatePrefix(fecha: unknown): string | null {
  const raw = readOptionalString(fecha);
  if (raw === null) {
    return null;
  }
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function indexScalarByHour(
  entries: unknown,
  parser: (value: unknown) => number | null,
): Map<string, number | null> {
  const map = new Map<string, number | null>();
  if (!Array.isArray(entries)) {
    return map;
  }

  for (const item of entries) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const periodo = readHourPeriodo(item['periodo']);
    if (periodo === null) {
      continue;
    }
    map.set(periodo, parser(item['value']));
  }
  return map;
}

function indexProbabilityEntries(entries: unknown): {
  readonly byHour: Map<string, number | null>;
  readonly byRange: readonly ProbabilityRangeEntry[];
} {
  const byHour = new Map<string, number | null>();
  const byRange: ProbabilityRangeEntry[] = [];

  if (!Array.isArray(entries)) {
    return { byHour, byRange };
  }

  for (const item of entries) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const rawPeriodo = readOptionalString(item['periodo']);
    if (rawPeriodo === null) {
      continue;
    }

    if (/^\d{2}$/.test(rawPeriodo)) {
      const hour = Number(rawPeriodo);
      if (hour >= 0 && hour <= 23) {
        byHour.set(rawPeriodo, readOptionalNumber(item['value']));
      }
      continue;
    }

    if (/^\d{4}$/.test(rawPeriodo)) {
      const startHour = Number(rawPeriodo.slice(0, 2));
      const endHour = Number(rawPeriodo.slice(2, 4));
      const prob = readOptionalNumber(item['value']);
      if (
        prob !== null &&
        startHour >= 0 &&
        startHour <= 24 &&
        endHour >= 0 &&
        endHour <= 24
      ) {
        byRange.push({ startHour, endHour, value: prob });
      }
    }
  }

  return { byHour, byRange };
}

function resolveProbabilityForHour(
  hourStr: string,
  byHour: Map<string, number | null>,
  byRange: readonly ProbabilityRangeEntry[],
): number | null {
  if (byHour.has(hourStr)) {
    return byHour.get(hourStr) ?? null;
  }

  const hour = Number(hourStr);
  for (const range of byRange) {
    if (range.startHour < range.endHour) {
      if (hour >= range.startHour && hour < range.endHour) {
        return range.value;
      }
    } else if (range.startHour > range.endHour) {
      if (hour >= range.startHour || hour < range.endHour) {
        return range.value;
      }
    }
  }

  return null;
}

function indexWindByHour(entries: unknown): Map<string, HourlyWindValue> {
  const map = new Map<string, HourlyWindValue>();
  if (!Array.isArray(entries)) {
    return map;
  }

  for (const item of entries) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const periodo = readHourPeriodo(item['periodo']);
    if (periodo === null) {
      continue;
    }

    // En AEMET `vientoAndRachaMax` mezcla registros de viento (`direccion`/`velocidad`)
    // con registros de racha maxima (`value`). Solo se toma el registro de viento sostenido.
    if (!('direccion' in item) && !('velocidad' in item)) {
      continue;
    }

    const direction = extractFirstString(item['direccion']);
    const speedKmh = extractFirstNumber(item['velocidad']);
    map.set(periodo, { speedKmh, direction });
  }

  return map;
}

function indexSkyStateByHour(
  entries: unknown,
): Map<string, HourlySkyStateValue> {
  const map = new Map<string, HourlySkyStateValue>();
  if (!Array.isArray(entries)) {
    return map;
  }

  for (const item of entries) {
    if (!isPlainRecord(item)) {
      continue;
    }
    const periodo = readHourPeriodo(item['periodo']);
    if (periodo === null) {
      continue;
    }
    map.set(periodo, {
      code: readOptionalString(item['value']),
      description: readOptionalString(item['descripcion']),
    });
  }

  return map;
}

/**
 * Normaliza el payload JSON de prediccion horaria municipal de AEMET OpenData.
 * Convierte `elaborado` y cada franja horaria desde hora local espanola (`Europe/Madrid`) a UTC.
 */
export function parseAemetForecasts(
  jsonText: string,
  defaultMunicipalityCode: string = AEMET_DEFAULTS.MUNICIPALITY_CODE,
): readonly NormalizedWeatherForecast[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error(
      'El payload de prediccion horaria AEMET no contiene un JSON valido.',
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error(
      'Se esperaba un array JSON en la respuesta de prediccion horaria AEMET.',
    );
  }

  const deduplicated = new Map<string, NormalizedWeatherForecast>();

  for (const municipalityEntry of parsed) {
    if (!isPlainRecord(municipalityEntry)) {
      continue;
    }

    const issuedAt = parseSpanishLocalDateTimeToUtc(
      readOptionalString(municipalityEntry['elaborado']),
    );
    if (issuedAt === null) {
      continue;
    }

    const municipalityCode =
      readOptionalString(municipalityEntry['id']) ?? defaultMunicipalityCode;
    const municipalityName = readOptionalString(municipalityEntry['nombre']);

    const prediccion = municipalityEntry['prediccion'];
    if (!isPlainRecord(prediccion) || !Array.isArray(prediccion['dia'])) {
      continue;
    }

    for (const dayEntry of prediccion['dia']) {
      if (!isPlainRecord(dayEntry)) {
        continue;
      }

      const datePrefix = extractDatePrefix(dayEntry['fecha']);
      if (datePrefix === null) {
        continue;
      }

      const tempMap = indexScalarByHour(
        dayEntry['temperatura'],
        readOptionalNumber,
      );
      const feelsLikeMap = indexScalarByHour(
        dayEntry['sensTermica'],
        readOptionalNumber,
      );
      const humidityMap = indexScalarByHour(
        dayEntry['humedadRelativa'],
        readOptionalNumber,
      );
      const precipitationMap = indexScalarByHour(
        dayEntry['precipitacion'],
        readPrecipitationMm,
      );
      const probIndex = indexProbabilityEntries(dayEntry['probPrecipitacion']);
      const windMap = indexWindByHour(dayEntry['vientoAndRachaMax']);
      const skyMap = indexSkyStateByHour(dayEntry['estadoCielo']);

      const hourKeys = new Set<string>([
        ...tempMap.keys(),
        ...feelsLikeMap.keys(),
        ...humidityMap.keys(),
        ...precipitationMap.keys(),
        ...probIndex.byHour.keys(),
        ...windMap.keys(),
        ...skyMap.keys(),
      ]);

      for (const hourStr of [...hourKeys].sort()) {
        const validFrom = parseSpanishLocalDateTimeToUtc(
          `${datePrefix}T${hourStr}:00:00`,
        );
        if (validFrom === null) {
          continue;
        }
        const validTo = new Date(validFrom.getTime() + ONE_HOUR_MS);

        const temperatureC = tempMap.get(hourStr) ?? null;
        const feelsLikeC = feelsLikeMap.get(hourStr) ?? null;
        const humidityPct = humidityMap.get(hourStr) ?? null;
        const precipitationMm = precipitationMap.get(hourStr) ?? null;
        const precipitationProbPct = resolveProbabilityForHour(
          hourStr,
          probIndex.byHour,
          probIndex.byRange,
        );
        const wind = windMap.get(hourStr);
        const sky = skyMap.get(hourStr);

        const rawPayload: Prisma.InputJsonObject = {
          fecha: datePrefix,
          periodo: hourStr,
          temperatura: temperatureC,
          sensTermica: feelsLikeC,
          humedadRelativa: humidityPct,
          precipitacion: precipitationMm,
          probPrecipitacion: precipitationProbPct,
          vientoVelocidadKmh: wind?.speedKmh ?? null,
          vientoDireccion: wind?.direction ?? null,
          estadoCieloCodigo: sky?.code ?? null,
          estadoCieloDescripcion: sky?.description ?? null,
        };

        const slot: NormalizedWeatherForecast = {
          municipalityCode,
          municipalityName,
          issuedAt,
          validFrom,
          validTo,
          temperatureC,
          feelsLikeC,
          humidityPct,
          precipitationMm,
          precipitationProbPct,
          windSpeedKmh: wind?.speedKmh ?? null,
          windDirection: wind?.direction ?? null,
          skyStateCode: sky?.code ?? null,
          skyStateDescription: sky?.description ?? null,
          rawPayload,
        };

        deduplicated.set(
          `${municipalityCode}::${issuedAt.toISOString()}::${validFrom.toISOString()}`,
          slot,
        );
      }
    }
  }

  return [...deduplicated.values()].sort(
    (a, b) => a.validFrom.getTime() - b.validFrom.getTime(),
  );
}
