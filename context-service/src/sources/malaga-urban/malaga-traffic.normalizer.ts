import {
  normalizeGeometryTo2D,
  parseSpanishLocalDateTimeToUtc,
  type GeoJsonGeometry2D,
} from '../../contracts/index.js';
import {
  isPlainRecord,
  parseGeoJsonFeatureCollection,
  pickCleanString,
  readCleanString,
  sanitizeProperties,
} from './malaga-geojson.utils.js';

export interface NormalizedTrafficRestriction {
  readonly externalId: string;
  readonly title: string | null;
  readonly restrictionType: string | null;
  readonly affectation: string | null;
  readonly street: string | null;
  readonly schedule: string | null;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  readonly geometry: GeoJsonGeometry2D;
  readonly properties: Record<string, unknown> | null;
}

export interface NormalizedMalagaTrafficDataset {
  readonly recordsRead: number;
  readonly skippedCount: number;
  readonly records: readonly NormalizedTrafficRestriction[];
}

const EXTERNAL_ID_KEYS = [
  'ID',
  'id',
  'ogc_fid',
  'OGC_FID',
  'NOMBRE',
  'nombre',
] as const;

const TITLE_KEYS = [
  'DESCRIPCION',
  'descripcion',
  'TITULO',
  'titulo',
  'NOMBRE',
  'nombre',
] as const;

const RESTRICTION_TYPE_KEYS = [
  'TIPOCORTE',
  'tipocorte',
  'TIPO_CORTE',
  'tipo_corte',
] as const;

const AFFECTATION_KEYS = [
  'TIPOAFECTACION',
  'tipoafectacion',
  'TIPO_AFECTACION',
  'tipo_afectacion',
  'AFECTACION',
  'afectacion',
] as const;

const STREET_KEYS = [
  'DIRECCION',
  'direccion',
  'CALLE',
  'calle',
  'VIA',
  'via',
] as const;

const SCHEDULE_KEYS = [
  'HORARIOS',
  'horarios',
  'HORARIO',
  'horario',
] as const;

const STARTS_AT_KEYS = [
  'DESDE',
  'desde',
  'FECHA_INICIO',
  'fecha_inicio',
] as const;

const ENDS_AT_KEYS = [
  'HASTA',
  'hasta',
  'FECHA_FIN',
  'fecha_fin',
] as const;

/**
 * Normalizador puro del dataset `da_cortesTrafico-4326.geojson` de Malaga.
 * Convierte geometrias 3D a 2D EPSG:4326, transforma fechas locales espanolas
 * (`DESDE`/`HASTA`) a UTC, limpia textos y deduplica por `externalId`.
 */
export function normalizeMalagaTrafficDataset(
  buffer: Buffer,
): NormalizedMalagaTrafficDataset {
  const { features } = parseGeoJsonFeatureCollection(
    buffer,
    'malaga_traffic_restrictions',
  );

  const byExternalId = new Map<string, NormalizedTrafficRestriction>();
  let skippedCount = 0;
  let firstError: string | null = null;

  for (const rawFeature of features) {
    if (!isPlainRecord(rawFeature) || rawFeature['type'] !== 'Feature') {
      skippedCount += 1;
      firstError ??= 'Elemento distinto de GeoJSON Feature.';
      continue;
    }

    let geometry: GeoJsonGeometry2D;
    try {
      geometry = normalizeGeometryTo2D(rawFeature['geometry']);
    } catch (error) {
      skippedCount += 1;
      firstError ??=
        error instanceof Error ? error.message : 'Geometria invalida.';
      continue;
    }

    const rawProps = isPlainRecord(rawFeature['properties'])
      ? rawFeature['properties']
      : {};

    const externalId =
      pickCleanString(rawProps, EXTERNAL_ID_KEYS) ??
      readCleanString(rawFeature['id']);

    if (externalId === null) {
      skippedCount += 1;
      firstError ??= 'Feature de corte de trafico sin identificador externo.';
      continue;
    }

    const title = pickCleanString(rawProps, TITLE_KEYS);
    const restrictionType = pickCleanString(rawProps, RESTRICTION_TYPE_KEYS);
    const affectation = pickCleanString(rawProps, AFFECTATION_KEYS);
    const street = pickCleanString(rawProps, STREET_KEYS);
    const schedule = pickCleanString(rawProps, SCHEDULE_KEYS);
    const startsAt = parseSpanishLocalDateTimeToUtc(
      pickCleanString(rawProps, STARTS_AT_KEYS),
    );
    const endsAt = parseSpanishLocalDateTimeToUtc(
      pickCleanString(rawProps, ENDS_AT_KEYS),
    );
    const properties = sanitizeProperties(rawProps);

    byExternalId.set(externalId, {
      externalId,
      title,
      restrictionType,
      affectation,
      street,
      schedule,
      startsAt,
      endsAt,
      geometry,
      properties,
    });
  }

  const records = Array.from(byExternalId.values());
  if (records.length === 0) {
    const detail = firstError !== null ? ` (${firstError})` : '';
    throw new Error(
      `El dataset malaga_traffic_restrictions no contiene ninguna feature valida${detail}; se aborta para preservar los datos previos.`,
    );
  }

  return {
    recordsRead: features.length,
    skippedCount,
    records,
  };
}
