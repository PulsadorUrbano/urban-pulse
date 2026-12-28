export interface ResumenContextoUrbano {
  weather: string | null;
  traffic: string | null;
  mobility: string | null;
  environment: string | null;
  demography: number | null;
}

export interface BloqueContextoExterno<T> {
  data: T;
  dataAsOf: string | null;
  stale: boolean;
  attribution: string;
}

export interface BarrioContextoExterno {
  code: string;
  name: string;
  districtCode: string | null;
  districtName: string | null;
}

export interface PoblacionContextoExterno {
  neighbourhoodCode: string;
  year: number;
  total: number;
  men: number | null;
  women: number | null;
}

export interface ObservacionMeteorologicaExterna {
  stationId: string;
  stationName: string | null;
  observedAt: string;
  temperatureC: number | null;
  minTemperatureC: number | null;
  maxTemperatureC: number | null;
  humidityPct: number | null;
  precipitationMm: number | null;
  windSpeedKmh: number | null;
  windGustKmh: number | null;
  windDirectionDeg: number | null;
  pressureHpa: number | null;
}

export interface PrediccionMeteorologicaExterna {
  municipalityCode: string;
  municipalityName: string | null;
  issuedAt: string;
  validFrom: string;
  validTo: string;
  temperatureC: number | null;
  feelsLikeC: number | null;
  humidityPct: number | null;
  precipitationMm: number | null;
  precipitationProbPct: number | null;
  windSpeedKmh: number | null;
  windDirection: string | null;
  skyStateCode: string | null;
  skyStateDescription: string | null;
}

export interface AvisoMeteorologicoExterno {
  capIdentifier: string;
  areaCode: string;
  areaName: string | null;
  event: string;
  severity: string;
  urgency: string | null;
  certainty: string | null;
  level: string | null;
  headline: string | null;
  description: string | null;
  sentAt: string;
  effectiveAt: string | null;
  onsetAt: string | null;
  expiresAt: string;
}

export interface MeteorologiaContextoExterno {
  observation: ObservacionMeteorologicaExterna | null;
  forecast: PrediccionMeteorologicaExterna | null;
  warnings: AvisoMeteorologicoExterno[];
}

export interface CorteTraficoContextoExterno {
  id: string;
  externalId: string;
  title: string | null;
  restrictionType: string | null;
  affectation: string | null;
  street: string | null;
  schedule: string | null;
  startsAt: string | null;
  endsAt: string | null;
  distanceMeters: number;
}

export interface ElementoUrbanoContextoExterno {
  id: string;
  sourceKey: string;
  externalId: string;
  featureType: string;
  category: string;
  name: string | null;
  address: string | null;
  latitude: number;
  longitude: number;
  distanceMeters: number;
}

export interface ContextoExternoIncidencia {
  query: {
    lat: number;
    lon: number;
    at: string;
    radius: number;
  };
  neighbourhood: BloqueContextoExterno<BarrioContextoExterno | null>;
  population: BloqueContextoExterno<PoblacionContextoExterno | null>;
  weather: BloqueContextoExterno<MeteorologiaContextoExterno>;
  trafficRestrictions: BloqueContextoExterno<CorteTraficoContextoExterno[]>;
  urbanFeatures: BloqueContextoExterno<ElementoUrbanoContextoExterno[]>;
}

export interface RespuestaContextoIncidencia {
  incidentId: string;
  urbanContext: ResumenContextoUrbano | null;
  externalContext: ContextoExternoIncidencia | null;
  available: boolean;
}
