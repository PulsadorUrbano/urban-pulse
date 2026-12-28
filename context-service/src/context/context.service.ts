import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  ContextResponse,
  LastIngestionRunSummary,
  NeighbourhoodContextData,
  PopulationContextData,
  SourceStatusItem,
  SourcesResponse,
  TrafficRestrictionData,
  UrbanFeatureData,
  WeatherForecastData,
  WeatherObservationData,
  WeatherWarningData,
} from '../contracts/context-api.contracts.js';
import { isWithinMalagaFallbackBbox } from '../contracts/geo.utils.js';
import { computeSourceStaleness } from '../contracts/ingestion.contracts.js';
import {
  AEMET_DEFAULTS,
  DATA_ATTRIBUTIONS,
  SOURCE_KEYS,
  URBAN_FEATURE_SOURCE_KEYS,
  WEATHER_SOURCE_KEYS,
  type SourceKey,
  type SourceProvider,
} from '../contracts/source-keys.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { ValidatedContextQuery } from './context-query.validator.js';

const HOURS_MS = 60 * 60 * 1000;
const OBSERVATION_LOOKBACK_MS = 24 * HOURS_MS;
const OBSERVATION_LOOKAHEAD_MS = 1 * HOURS_MS;
const NEARBY_RESULTS_LIMIT = 50;

const OUTSIDE_MALAGA_ERROR =
  'Las coordenadas indicadas estan fuera del termino municipal de Malaga.';

interface DataSourceSnapshot {
  readonly sourceKey: string;
  readonly provider: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly refreshIntervalSeconds: number | null;
  readonly attribution: string;
  readonly license: string;
  readonly lastStatus: string | null;
  readonly lastSuccessAt: Date | null;
  readonly lastDataAsOf: Date | null;
  readonly lastError: string | null;
}

interface NeighbourhoodRow {
  readonly code: string;
  readonly name: string;
  readonly districtCode: string | null;
  readonly districtName: string | null;
  readonly dataAsOf: Date | string;
}

interface ExistsRow {
  readonly hasAny: boolean;
}

interface WeatherObservationRow {
  readonly stationId: string;
  readonly stationName: string | null;
  readonly observedAt: Date | string;
  readonly temperatureC: number | null;
  readonly minTemperatureC: number | null;
  readonly maxTemperatureC: number | null;
  readonly humidityPct: number | null;
  readonly precipitationMm: number | null;
  readonly windSpeedKmh: number | null;
  readonly windGustKmh: number | null;
  readonly windDirectionDeg: number | null;
  readonly pressureHpa: number | null;
}

interface WeatherWarningRow {
  readonly capIdentifier: string;
  readonly areaCode: string;
  readonly areaName: string | null;
  readonly event: string;
  readonly severity: string;
  readonly urgency: string | null;
  readonly certainty: string | null;
  readonly level: string | null;
  readonly headline: string | null;
  readonly description: string | null;
  readonly sentAt: Date | string;
  readonly effectiveAt: Date | string | null;
  readonly onsetAt: Date | string | null;
  readonly expiresAt: Date | string;
}

interface TrafficRestrictionRow {
  readonly id: string;
  readonly externalId: string;
  readonly title: string | null;
  readonly restrictionType: string | null;
  readonly affectation: string | null;
  readonly street: string | null;
  readonly schedule: string | null;
  readonly startsAt: Date | string | null;
  readonly endsAt: Date | string | null;
  readonly dataAsOf: Date | string;
  readonly distanceMeters: number;
}

interface UrbanFeatureRow {
  readonly id: string;
  readonly sourceKey: string;
  readonly externalId: string;
  readonly featureType: string;
  readonly category: string;
  readonly name: string | null;
  readonly address: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly dataAsOf: Date | string;
  readonly distanceMeters: number;
}

function toDate(value: Date | string | null | undefined): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toIsoString(value: Date | string | null | undefined): string | null {
  const date = toDate(value);
  return date ? date.toISOString() : null;
}

function toRequiredIsoString(value: Date | string): string {
  const date = toDate(value);
  return date ? date.toISOString() : String(value);
}

function getLatestIso(
  values: ReadonlyArray<Date | string | null | undefined>,
): string | null {
  let latest: Date | null = null;
  for (const value of values) {
    const date = toDate(value);
    if (date !== null && (latest === null || date.getTime() > latest.getTime())) {
      latest = date;
    }
  }
  return latest ? latest.toISOString() : null;
}

function isSourceStale(
  source: DataSourceSnapshot | undefined,
  now: Date,
): boolean {
  if (source === undefined) {
    return true;
  }
  return computeSourceStaleness(
    {
      lastStatus: source.lastStatus,
      lastSuccessAt: source.lastSuccessAt,
      refreshIntervalSeconds: source.refreshIntervalSeconds,
    },
    now,
  );
}

function getSourceAttribution(
  source: DataSourceSnapshot | undefined,
  fallback: string,
): string {
  return source?.attribution ?? fallback;
}

@Injectable()
export class ContextService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Resuelve el contexto urbano y meteorologico para unas coordenadas de Malaga
   * y un instante temporal determinado.
   */
  async getContext(
    params: ValidatedContextQuery,
    now: Date = new Date(),
  ): Promise<ContextResponse> {
    const { lat, lon, at, radius } = params;

    const matchedNeighbourhood = await this.resolveAndValidateNeighbourhood(
      lat,
      lon,
    );

    const [
      dataSources,
      populationRow,
      observationRow,
      forecastRow,
      warningRows,
      trafficRows,
      urbanFeatureRows,
    ] = await Promise.all([
      this.prisma.dataSource.findMany(),
      matchedNeighbourhood !== null
        ? this.prisma.populationStat.findFirst({
            where: { neighbourhoodCode: matchedNeighbourhood.code },
            orderBy: { year: 'desc' },
          })
        : Promise.resolve(null),
      this.queryWeatherObservation(at),
      this.prisma.weatherForecast.findFirst({
        where: {
          municipalityCode: AEMET_DEFAULTS.MUNICIPALITY_CODE,
          validFrom: { lte: at },
          validTo: { gt: at },
        },
        orderBy: { issuedAt: 'desc' },
      }),
      this.queryWeatherWarnings(lat, lon, at),
      this.queryTrafficRestrictions(lat, lon, radius, at),
      this.queryUrbanFeatures(lat, lon, radius),
    ]);

    const sourceMap = new Map<string, DataSourceSnapshot>();
    for (const source of dataSources) {
      sourceMap.set(source.sourceKey, source);
    }

    const neighbourhoodSource = sourceMap.get(SOURCE_KEYS.MALAGA_NEIGHBOURHOODS);
    const neighbourhoodData: NeighbourhoodContextData | null =
      matchedNeighbourhood !== null
        ? {
            code: matchedNeighbourhood.code,
            name: matchedNeighbourhood.name,
            districtCode: matchedNeighbourhood.districtCode,
            districtName: matchedNeighbourhood.districtName,
          }
        : null;

    const populationSource = sourceMap.get(SOURCE_KEYS.MALAGA_POPULATION);
    const populationData: PopulationContextData | null =
      populationRow !== null
        ? {
            neighbourhoodCode: populationRow.neighbourhoodCode,
            year: populationRow.year,
            total: populationRow.totalPopulation,
            men: populationRow.menPopulation,
            women: populationRow.womenPopulation,
          }
        : null;

    const observationData: WeatherObservationData | null =
      observationRow !== null
        ? {
            stationId: observationRow.stationId,
            stationName: observationRow.stationName,
            observedAt: toRequiredIsoString(observationRow.observedAt),
            temperatureC: observationRow.temperatureC,
            minTemperatureC: observationRow.minTemperatureC,
            maxTemperatureC: observationRow.maxTemperatureC,
            humidityPct: observationRow.humidityPct,
            precipitationMm: observationRow.precipitationMm,
            windSpeedKmh: observationRow.windSpeedKmh,
            windGustKmh: observationRow.windGustKmh,
            windDirectionDeg: observationRow.windDirectionDeg,
            pressureHpa: observationRow.pressureHpa,
          }
        : null;

    const forecastData: WeatherForecastData | null =
      forecastRow !== null
        ? {
            municipalityCode: forecastRow.municipalityCode,
            municipalityName: forecastRow.municipalityName,
            issuedAt: forecastRow.issuedAt.toISOString(),
            validFrom: forecastRow.validFrom.toISOString(),
            validTo: forecastRow.validTo.toISOString(),
            temperatureC: forecastRow.temperatureC,
            feelsLikeC: forecastRow.feelsLikeC,
            humidityPct: forecastRow.humidityPct,
            precipitationMm: forecastRow.precipitationMm,
            precipitationProbPct: forecastRow.precipitationProbPct,
            windSpeedKmh: forecastRow.windSpeedKmh,
            windDirection: forecastRow.windDirection,
            skyStateCode: forecastRow.skyStateCode,
            skyStateDescription: forecastRow.skyStateDescription,
          }
        : null;

    const warningsData: readonly WeatherWarningData[] = warningRows.map(
      (row) => ({
        capIdentifier: row.capIdentifier,
        areaCode: row.areaCode,
        areaName: row.areaName,
        event: row.event,
        severity: row.severity,
        urgency: row.urgency,
        certainty: row.certainty,
        level: row.level,
        headline: row.headline,
        description: row.description,
        sentAt: toRequiredIsoString(row.sentAt),
        effectiveAt: toIsoString(row.effectiveAt),
        onsetAt: toIsoString(row.onsetAt),
        expiresAt: toRequiredIsoString(row.expiresAt),
      }),
    );

    const weatherSources = WEATHER_SOURCE_KEYS.map((key) => sourceMap.get(key));
    const weatherStale = weatherSources.some((source) =>
      isSourceStale(source, now),
    );
    const weatherAttribution =
      weatherSources.find((source) => source !== undefined)?.attribution ??
      DATA_ATTRIBUTIONS.AEMET;
    const weatherDataAsOf = getLatestIso([
      observationRow?.observedAt,
      forecastRow?.issuedAt,
      ...warningRows.map((row) => row.sentAt),
      ...weatherSources.map((source) => source?.lastDataAsOf),
    ]);

    const trafficSource = sourceMap.get(
      SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS,
    );
    const trafficData: readonly TrafficRestrictionData[] = trafficRows.map(
      (row) => ({
        id: row.id,
        externalId: row.externalId,
        title: row.title,
        restrictionType: row.restrictionType,
        affectation: row.affectation,
        street: row.street,
        schedule: row.schedule,
        startsAt: toIsoString(row.startsAt),
        endsAt: toIsoString(row.endsAt),
        distanceMeters: Number(row.distanceMeters),
      }),
    );

    const enabledUrbanSources = URBAN_FEATURE_SOURCE_KEYS.map((key) =>
      sourceMap.get(key),
    ).filter(
      (source): source is DataSourceSnapshot =>
        source !== undefined && source.enabled,
    );
    const urbanFeaturesStale =
      enabledUrbanSources.length === 0 ||
      enabledUrbanSources.some((source) => isSourceStale(source, now));
    const urbanFeaturesAttribution =
      enabledUrbanSources[0]?.attribution ?? DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA;
    const urbanFeaturesDataAsOf = getLatestIso([
      ...urbanFeatureRows.map((row) => row.dataAsOf),
      ...enabledUrbanSources.map((source) => source.lastDataAsOf),
    ]);
    const urbanFeaturesData: readonly UrbanFeatureData[] = urbanFeatureRows.map(
      (row) => ({
        id: row.id,
        sourceKey: row.sourceKey as SourceKey,
        externalId: row.externalId,
        featureType: row.featureType,
        category: row.category,
        name: row.name,
        address: row.address,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
        distanceMeters: Number(row.distanceMeters),
      }),
    );

    return {
      query: {
        lat,
        lon,
        at: at.toISOString(),
        radius,
      },
      neighbourhood: {
        data: neighbourhoodData,
        dataAsOf: getLatestIso([
          matchedNeighbourhood?.dataAsOf,
          neighbourhoodSource?.lastDataAsOf,
        ]),
        stale: isSourceStale(neighbourhoodSource, now),
        attribution: getSourceAttribution(
          neighbourhoodSource,
          DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
        ),
      },
      population: {
        data: populationData,
        dataAsOf: getLatestIso([
          populationRow?.dataAsOf,
          populationSource?.lastDataAsOf,
        ]),
        stale: isSourceStale(populationSource, now),
        attribution: getSourceAttribution(
          populationSource,
          DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
        ),
      },
      weather: {
        data: {
          observation: observationData,
          forecast: forecastData,
          warnings: warningsData,
        },
        dataAsOf: weatherDataAsOf,
        stale: weatherStale,
        attribution: weatherAttribution,
      },
      trafficRestrictions: {
        data: trafficData,
        dataAsOf: getLatestIso([
          ...trafficRows.map((row) => row.dataAsOf),
          trafficSource?.lastDataAsOf,
        ]),
        stale: isSourceStale(trafficSource, now),
        attribution: getSourceAttribution(
          trafficSource,
          DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
        ),
      },
      urbanFeatures: {
        data: urbanFeaturesData,
        dataAsOf: urbanFeaturesDataAsOf,
        stale: urbanFeaturesStale,
        attribution: urbanFeaturesAttribution,
      },
    };
  }

  /**
   * Devuelve el estado operativo, frescura y ultima ejecucion de cada fuente de datos.
   */
  async getSources(now: Date = new Date()): Promise<SourcesResponse> {
    const sources = await this.prisma.dataSource.findMany({
      orderBy: { sourceKey: 'asc' },
      include: {
        runs: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
    });

    const items: SourceStatusItem[] = sources.map((source) => {
      const latestRun = source.runs[0] ?? null;
      const lastRun: LastIngestionRunSummary | null =
        latestRun !== null
          ? {
              id: latestRun.id,
              trigger: latestRun.trigger,
              status: latestRun.status,
              startedAt: latestRun.startedAt.toISOString(),
              finishedAt: toIsoString(latestRun.finishedAt),
              durationMs: latestRun.durationMs,
              httpStatus: latestRun.httpStatus,
              attempts: latestRun.attempts,
              recordsRead: latestRun.recordsRead,
              recordsWritten: latestRun.recordsWritten,
              dataAsOf: toIsoString(latestRun.dataAsOf),
              errorMessage: latestRun.errorMessage,
            }
          : null;

      return {
        sourceKey: source.sourceKey as SourceKey,
        provider: source.provider as SourceProvider,
        name: source.name,
        enabled: source.enabled,
        refreshIntervalSeconds: source.refreshIntervalSeconds,
        attribution: source.attribution,
        license: source.license,
        lastStatus: source.lastStatus,
        lastSuccessAt: toIsoString(source.lastSuccessAt),
        dataAsOf: toIsoString(source.lastDataAsOf),
        stale: computeSourceStaleness(
          {
            lastStatus: source.lastStatus,
            lastSuccessAt: source.lastSuccessAt,
            refreshIntervalSeconds: source.refreshIntervalSeconds,
          },
          now,
        ),
        lastError: source.lastError,
        lastRun,
      };
    });

    return {
      generatedAt: now.toISOString(),
      sources: items,
    };
  }

  private async resolveAndValidateNeighbourhood(
    lat: number,
    lon: number,
  ): Promise<NeighbourhoodRow | null> {
    const neighbourhoodRows = await this.prisma.$queryRaw<NeighbourhoodRow[]>`
      SELECT
        code,
        name,
        district_code AS "districtCode",
        district_name AS "districtName",
        data_as_of AS "dataAsOf"
      FROM "neighbourhood"
      WHERE ST_Covers(
        geom,
        ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)
      )
      LIMIT 1
    `;

    const matched = neighbourhoodRows[0] ?? null;
    if (matched !== null) {
      return matched;
    }

    const existsRows = await this.prisma.$queryRaw<ExistsRow[]>`
      SELECT EXISTS(SELECT 1 FROM "neighbourhood") AS "hasAny"
    `;
    const hasAny = existsRows[0]?.hasAny === true;

    if (hasAny) {
      throw new BadRequestException(OUTSIDE_MALAGA_ERROR);
    }

    if (!isWithinMalagaFallbackBbox(lat, lon)) {
      throw new BadRequestException(OUTSIDE_MALAGA_ERROR);
    }

    return null;
  }

  private async queryWeatherObservation(
    at: Date,
  ): Promise<WeatherObservationRow | null> {
    const windowStart = new Date(at.getTime() - OBSERVATION_LOOKBACK_MS);
    const windowEnd = new Date(at.getTime() + OBSERVATION_LOOKAHEAD_MS);

    const rows = await this.prisma.$queryRaw<WeatherObservationRow[]>`
      SELECT
        station_id AS "stationId",
        station_name AS "stationName",
        observed_at AS "observedAt",
        temperature_c AS "temperatureC",
        min_temperature_c AS "minTemperatureC",
        max_temperature_c AS "maxTemperatureC",
        humidity_pct AS "humidityPct",
        precipitation_mm AS "precipitationMm",
        wind_speed_kmh AS "windSpeedKmh",
        wind_gust_kmh AS "windGustKmh",
        wind_direction_deg AS "windDirectionDeg",
        pressure_hpa AS "pressureHpa"
      FROM "weather_observation"
      WHERE station_id = ${AEMET_DEFAULTS.STATION_ID}
        AND observed_at >= ${windowStart}
        AND observed_at <= ${windowEnd}
      ORDER BY ABS(EXTRACT(EPOCH FROM (observed_at - ${at}))) ASC
      LIMIT 1
    `;

    return rows[0] ?? null;
  }

  private async queryWeatherWarnings(
    lat: number,
    lon: number,
    at: Date,
  ): Promise<WeatherWarningRow[]> {
    return this.prisma.$queryRaw<WeatherWarningRow[]>`
      SELECT
        cap_identifier AS "capIdentifier",
        area_code AS "areaCode",
        area_name AS "areaName",
        event,
        severity,
        urgency,
        certainty,
        level,
        headline,
        description,
        sent_at AS "sentAt",
        effective_at AS "effectiveAt",
        onset_at AS "onsetAt",
        expires_at AS "expiresAt"
      FROM "weather_warning"
      WHERE msg_type IN ('Alert', 'Update')
        AND (superseded_at IS NULL OR superseded_at > ${at})
        AND sent_at <= ${at}
        AND COALESCE(onset_at, effective_at, sent_at) <= ${at}
        AND expires_at >= ${at}
        AND (
          geom IS NULL
          OR ST_Covers(
            geom,
            ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)
          )
        )
      ORDER BY sent_at DESC
    `;
  }

  private async queryTrafficRestrictions(
    lat: number,
    lon: number,
    radius: number,
    at: Date,
  ): Promise<TrafficRestrictionRow[]> {
    return this.prisma.$queryRaw<TrafficRestrictionRow[]>`
      SELECT
        id,
        external_id AS "externalId",
        title,
        restriction_type AS "restrictionType",
        affectation,
        street,
        schedule,
        starts_at AS "startsAt",
        ends_at AS "endsAt",
        data_as_of AS "dataAsOf",
        ROUND(
          ST_Distance(
            geom::geography,
            ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography
          )::numeric,
          1
        )::double precision AS "distanceMeters"
      FROM "traffic_restriction"
      WHERE ST_DWithin(
        geom::geography,
        ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography,
        ${radius}
      )
        AND (starts_at IS NULL OR starts_at <= ${at})
        AND (ends_at IS NULL OR ends_at >= ${at})
      ORDER BY "distanceMeters" ASC
      LIMIT ${NEARBY_RESULTS_LIMIT}
    `;
  }

  private async queryUrbanFeatures(
    lat: number,
    lon: number,
    radius: number,
  ): Promise<UrbanFeatureRow[]> {
    return this.prisma.$queryRaw<UrbanFeatureRow[]>`
      SELECT
        id,
        source_key AS "sourceKey",
        external_id AS "externalId",
        feature_type AS "featureType",
        category,
        name,
        address,
        ST_Y(geom)::double precision AS "latitude",
        ST_X(geom)::double precision AS "longitude",
        data_as_of AS "dataAsOf",
        ROUND(
          ST_Distance(
            geom::geography,
            ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography
          )::numeric,
          1
        )::double precision AS "distanceMeters"
      FROM "urban_feature"
      WHERE ST_DWithin(
        geom::geography,
        ST_SetSRID(ST_MakePoint(${lon}, ${lat}), 4326)::geography,
        ${radius}
      )
      ORDER BY "distanceMeters" ASC
      LIMIT ${NEARBY_RESULTS_LIMIT}
    `;
  }
}
