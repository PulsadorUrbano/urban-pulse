import { BadRequestException } from '@nestjs/common';
import { CONTEXT_QUERY_DEFAULTS } from '../contracts/context-api.contracts.js';

export interface RawContextQuery {
  readonly lat?: string;
  readonly lon?: string;
  readonly at?: string;
  readonly radius?: string;
}

export interface ValidatedContextQuery {
  readonly lat: number;
  readonly lon: number;
  readonly at: Date;
  readonly radius: number;
}

function parseRequiredCoordinate(
  rawValue: string | undefined,
  paramName: 'lat' | 'lon',
  min: number,
  max: number,
): number {
  if (typeof rawValue !== 'string' || rawValue.trim().length === 0) {
    throw new BadRequestException(`El parametro "${paramName}" es obligatorio.`);
  }

  const parsed = Number(rawValue.trim());
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new BadRequestException(
      `El parametro "${paramName}" debe ser un numero finito entre ${min} y ${max}.`,
    );
  }

  return parsed;
}

function parseOptionalAt(rawValue: string | undefined, now: Date): Date {
  if (rawValue === undefined) {
    return now;
  }

  if (typeof rawValue !== 'string') {
    throw new BadRequestException(
      'El parametro "at" debe ser una fecha ISO-8601 valida.',
    );
  }

  const trimmed = rawValue.trim();
  const parsedMs = trimmed.length > 0 ? Date.parse(trimmed) : Number.NaN;
  if (Number.isNaN(parsedMs)) {
    throw new BadRequestException(
      'El parametro "at" debe ser una fecha ISO-8601 valida.',
    );
  }

  return new Date(parsedMs);
}

function parseOptionalRadius(rawValue: string | undefined): number {
  if (rawValue === undefined) {
    return CONTEXT_QUERY_DEFAULTS.DEFAULT_RADIUS_METERS;
  }

  if (typeof rawValue !== 'string' || rawValue.trim().length === 0) {
    throw new BadRequestException(
      `El parametro "radius" debe ser un numero finito entre ${CONTEXT_QUERY_DEFAULTS.MIN_RADIUS_METERS} y ${CONTEXT_QUERY_DEFAULTS.MAX_RADIUS_METERS}.`,
    );
  }

  const parsed = Number(rawValue.trim());
  if (
    !Number.isFinite(parsed) ||
    parsed < CONTEXT_QUERY_DEFAULTS.MIN_RADIUS_METERS ||
    parsed > CONTEXT_QUERY_DEFAULTS.MAX_RADIUS_METERS
  ) {
    throw new BadRequestException(
      `El parametro "radius" debe ser un numero finito entre ${CONTEXT_QUERY_DEFAULTS.MIN_RADIUS_METERS} y ${CONTEXT_QUERY_DEFAULTS.MAX_RADIUS_METERS}.`,
    );
  }

  return parsed;
}

/**
 * Valida y normaliza los parametros de consulta de `GET /v1/context`.
 */
export function parseAndValidateContextQuery(
  raw: RawContextQuery,
  now: Date = new Date(),
): ValidatedContextQuery {
  const lat = parseRequiredCoordinate(raw.lat, 'lat', -90, 90);
  const lon = parseRequiredCoordinate(raw.lon, 'lon', -180, 180);
  const at = parseOptionalAt(raw.at, now);
  const radius = parseOptionalRadius(raw.radius);

  return { lat, lon, at, radius };
}
