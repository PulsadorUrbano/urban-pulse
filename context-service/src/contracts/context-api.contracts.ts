import type { SourceKey, SourceProvider } from './source-keys.js';

export const CONTEXT_QUERY_DEFAULTS = {
  DEFAULT_RADIUS_METERS: 250,
  MIN_RADIUS_METERS: 10,
  MAX_RADIUS_METERS: 2000,
} as const;

export const MALAGA_FALLBACK_BBOX = {
  minLat: 36.64,
  maxLat: 36.88,
  minLon: -4.62,
  maxLon: -4.25,
} as const;

export interface ContextBlock<T> {
  readonly data: T;
  readonly dataAsOf: string | null;
  readonly stale: boolean;
  readonly attribution: string;
}

export interface NeighbourhoodContextData {
  readonly code: string;
  readonly name: string;
  readonly districtCode: string | null;
  readonly districtName: string | null;
}

export interface PopulationContextData {
  readonly neighbourhoodCode: string;
  readonly year: number;
  readonly total: number;
  readonly men: number | null;
  readonly women: number | null;
}

export interface WeatherObservationData {
  readonly stationId: string;
  readonly stationName: string | null;
  readonly observedAt: string;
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

export interface WeatherForecastData {
  readonly municipalityCode: string;
  readonly municipalityName: string | null;
  readonly issuedAt: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly temperatureC: number | null;
  readonly feelsLikeC: number | null;
  readonly humidityPct: number | null;
  readonly precipitationMm: number | null;
  readonly precipitationProbPct: number | null;
  readonly windSpeedKmh: number | null;
  readonly windDirection: string | null;
  readonly skyStateCode: string | null;
  readonly skyStateDescription: string | null;
}

export interface WeatherWarningData {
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
  readonly sentAt: string;
  readonly effectiveAt: string | null;
  readonly onsetAt: string | null;
  readonly expiresAt: string;
}

export interface WeatherContextData {
  readonly observation: WeatherObservationData | null;
  readonly forecast: WeatherForecastData | null;
  readonly warnings: readonly WeatherWarningData[];
}

export interface TrafficRestrictionData {
  readonly id: string;
  readonly externalId: string;
  readonly title: string | null;
  readonly restrictionType: string | null;
  readonly affectation: string | null;
  readonly street: string | null;
  readonly schedule: string | null;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly distanceMeters: number;
}

export interface UrbanFeatureData {
  readonly id: string;
  readonly sourceKey: SourceKey;
  readonly externalId: string;
  readonly featureType: string;
  readonly category: string;
  readonly name: string | null;
  readonly address: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly distanceMeters: number;
}

export interface ContextResponse {
  readonly query: {
    readonly lat: number;
    readonly lon: number;
    readonly at: string;
    readonly radius: number;
  };
  readonly neighbourhood: ContextBlock<NeighbourhoodContextData | null>;
  readonly population: ContextBlock<PopulationContextData | null>;
  readonly weather: ContextBlock<WeatherContextData>;
  readonly trafficRestrictions: ContextBlock<readonly TrafficRestrictionData[]>;
  readonly urbanFeatures: ContextBlock<readonly UrbanFeatureData[]>;
}

export interface LastIngestionRunSummary {
  readonly id: string;
  readonly trigger: string;
  readonly status: string;
  readonly startedAt: string;
  readonly finishedAt: string | null;
  readonly durationMs: number | null;
  readonly httpStatus: number | null;
  readonly attempts: number;
  readonly recordsRead: number;
  readonly recordsWritten: number;
  readonly dataAsOf: string | null;
  readonly errorMessage: string | null;
}

export interface SourceStatusItem {
  readonly sourceKey: SourceKey;
  readonly provider: SourceProvider;
  readonly name: string;
  readonly enabled: boolean;
  readonly refreshIntervalSeconds: number | null;
  readonly attribution: string;
  readonly license: string;
  readonly lastStatus: string | null;
  readonly lastSuccessAt: string | null;
  readonly dataAsOf: string | null;
  readonly stale: boolean;
  readonly lastError: string | null;
  readonly lastRun: LastIngestionRunSummary | null;
}

export interface SourcesResponse {
  readonly generatedAt: string;
  readonly sources: readonly SourceStatusItem[];
}
