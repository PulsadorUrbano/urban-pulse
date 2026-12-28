import {
  normalizeGeometryTo2D,
  type GeoJsonPoint2D,
} from '../../contracts/index.js';
import {
  isPlainRecord,
  parseGeoJsonFeatureCollection,
  pickCleanString,
  readCleanString,
  sanitizeProperties,
} from './malaga-geojson.utils.js';

export interface NormalizedUrbanFeature {
  readonly externalId: string;
  readonly name: string | null;
  readonly address: string | null;
  readonly geometry: GeoJsonPoint2D;
  readonly properties: Record<string, unknown> | null;
}

export interface NormalizedUrbanFeatureDataset {
  readonly recordsRead: number;
  readonly skippedCount: number;
  readonly records: readonly NormalizedUrbanFeature[];
}

const EXTERNAL_ID_KEYS = [
  'ogc_fid',
  'OGC_FID',
  'ID',
  'id',
  'referencia',
  'REFERENCIA',
  'codigo',
  'CODIGO',
] as const;

const NAME_KEYS = [
  'name',
  'NAME',
  'NOMBRE',
  'nombre',
  'referencia',
  'REFERENCIA',
  'titulo',
  'TITULO',
] as const;

const ADDRESS_KEYS = [
  'direccion',
  'DIRECCION',
  'ubicacion',
  'UBICACION',
  'calle',
  'CALLE',
  'description',
  'DESCRIPCION',
  'descripcion',
] as const;

/**
 * Normalizador puro de datasets GeoJSON puntuales de activos urbanos de Malaga
 * (contenedores RSU, envases, papel/carton, vidrio y fuentes de agua potable).
 * Exige geometria `Point` valida en WGS84 (recortando Z a 2D), rechaza errores XML
 * y colecciones vacias, y deduplica por `externalId`.
 */
export function normalizeMalagaUrbanFeatureDataset(
  buffer: Buffer,
  datasetLabel = 'malaga_urban_feature',
): NormalizedUrbanFeatureDataset {
  const { features } = parseGeoJsonFeatureCollection(buffer, datasetLabel);

  const byExternalId = new Map<string, NormalizedUrbanFeature>();
  let skippedCount = 0;
  let firstError: string | null = null;

  for (const rawFeature of features) {
    if (!isPlainRecord(rawFeature) || rawFeature['type'] !== 'Feature') {
      skippedCount += 1;
      firstError ??= 'Elemento distinto de GeoJSON Feature.';
      continue;
    }

    let pointGeometry: GeoJsonPoint2D;
    try {
      const normalizedGeom = normalizeGeometryTo2D(rawFeature['geometry']);
      if (normalizedGeom.type !== 'Point') {
        throw new Error(
          `Se esperaba geometria Point para activo urbano y se recibio ${normalizedGeom.type}.`,
        );
      }
      pointGeometry = normalizedGeom;
    } catch (error) {
      skippedCount += 1;
      firstError ??=
        error instanceof Error ? error.message : 'Geometria puntual invalida.';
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
      firstError ??= 'Activo urbano sin identificador externo valido.';
      continue;
    }

    const name = pickCleanString(rawProps, NAME_KEYS);
    const address = pickCleanString(rawProps, ADDRESS_KEYS);
    const properties = sanitizeProperties(rawProps);

    byExternalId.set(externalId, {
      externalId,
      name,
      address,
      geometry: pointGeometry,
      properties,
    });
  }

  const records = Array.from(byExternalId.values());
  if (records.length === 0) {
    const detail = firstError !== null ? ` (${firstError})` : '';
    throw new Error(
      `El dataset ${datasetLabel} no contiene ningun punto valido${detail}; se aborta para preservar los datos previos.`,
    );
  }

  return {
    recordsRead: features.length,
    skippedCount,
    records,
  };
}
