export const SOURCE_KEYS = {
  MALAGA_NEIGHBOURHOODS: 'malaga_neighbourhoods',
  MALAGA_POPULATION: 'malaga_population',
  MALAGA_TRAFFIC_RESTRICTIONS: 'malaga_traffic_restrictions',
  MALAGA_CONTAINERS_RSU: 'malaga_containers_rsu',
  MALAGA_CONTAINERS_PACKAGING: 'malaga_containers_packaging',
  MALAGA_CONTAINERS_PAPER: 'malaga_containers_paper',
  MALAGA_CONTAINERS_GLASS: 'malaga_containers_glass',
  MALAGA_DRINKING_FOUNTAINS: 'malaga_drinking_fountains',
  AEMET_OBSERVATION: 'aemet_observation',
  AEMET_FORECAST: 'aemet_forecast',
  AEMET_WARNING: 'aemet_warning',
} as const;

export type SourceKey = (typeof SOURCE_KEYS)[keyof typeof SOURCE_KEYS];

export type SourceProvider = 'malaga_open_data' | 'aemet';

export const ALL_SOURCE_KEYS: readonly SourceKey[] = [
  SOURCE_KEYS.MALAGA_NEIGHBOURHOODS,
  SOURCE_KEYS.MALAGA_POPULATION,
  SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS,
  SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
  SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING,
  SOURCE_KEYS.MALAGA_CONTAINERS_PAPER,
  SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
  SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS,
  SOURCE_KEYS.AEMET_OBSERVATION,
  SOURCE_KEYS.AEMET_FORECAST,
  SOURCE_KEYS.AEMET_WARNING,
] as const;

export const URBAN_FEATURE_SOURCE_KEYS: readonly SourceKey[] = [
  SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
  SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING,
  SOURCE_KEYS.MALAGA_CONTAINERS_PAPER,
  SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
  SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS,
] as const;

export const WEATHER_SOURCE_KEYS: readonly SourceKey[] = [
  SOURCE_KEYS.AEMET_OBSERVATION,
  SOURCE_KEYS.AEMET_FORECAST,
  SOURCE_KEYS.AEMET_WARNING,
] as const;

export const DATA_ATTRIBUTIONS = {
  MALAGA_OPEN_DATA:
    'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
  AEMET: 'Agencia Estatal de Meteorología (AEMET) - AEMET OpenData',
} as const;

export const DATA_LICENSES = {
  CC_BY_4_0: 'CC BY 4.0',
  AEMET_OPENDATA: 'Nota legal AEMET OpenData',
} as const;

export const DEFAULT_SOURCE_URLS: Readonly<Record<SourceKey, string>> = {
  [SOURCE_KEYS.MALAGA_NEIGHBOURHOODS]:
    'https://datosabiertos.malaga.eu/recursos/urbanismoEInfraestructura/planimetria/callejero/da_cartografiaBarrio-4326.geojson',
  [SOURCE_KEYS.MALAGA_POPULATION]:
    'https://datosabiertos.malaga.eu/recursos/demografia/padron/2021/padronbarrios.csv',
  [SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS]:
    'https://datosabiertos.malaga.eu/recursos/transporte/trafico/da_cortesTrafico-4326.geojson',
  [SOURCE_KEYS.MALAGA_CONTAINERS_RSU]:
    'https://datosabiertos.malaga.eu/recursos/ambiente/limasa/da_rsu-4326.geojson',
  [SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING]:
    'https://datosabiertos.malaga.eu/recursos/ambiente/limasa/da_envases-4326.geojson',
  [SOURCE_KEYS.MALAGA_CONTAINERS_PAPER]:
    'https://datosabiertos.malaga.eu/recursos/ambiente/limasa/da_papelCarton-4326.geojson',
  [SOURCE_KEYS.MALAGA_CONTAINERS_GLASS]:
    'https://datosabiertos.malaga.eu/recursos/ambiente/contenedores/da_amb_contenedoresvidrio-4326.geojson',
  [SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS]:
    'https://datosabiertos.malaga.eu/recursos/ambiente/fuentesaguapotable/da_medioAmbiente_fuentes-4326.geojson',
  [SOURCE_KEYS.AEMET_OBSERVATION]:
    'https://opendata.aemet.es/opendata/api/observacion/convencional/datos/estacion/6155A',
  [SOURCE_KEYS.AEMET_FORECAST]:
    'https://opendata.aemet.es/opendata/api/prediccion/especifica/municipio/horaria/29067',
  [SOURCE_KEYS.AEMET_WARNING]:
    'https://opendata.aemet.es/opendata/api/avisos_cap/ultimoelaborado/area/61',
};

export const DEFAULT_REFRESH_INTERVALS_SECONDS: Readonly<
  Record<SourceKey, number | null>
> = {
  [SOURCE_KEYS.MALAGA_NEIGHBOURHOODS]: 604800,
  [SOURCE_KEYS.MALAGA_POPULATION]: 604800,
  [SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS]: 86400,
  [SOURCE_KEYS.MALAGA_CONTAINERS_RSU]: 86400,
  [SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING]: 86400,
  [SOURCE_KEYS.MALAGA_CONTAINERS_PAPER]: 86400,
  [SOURCE_KEYS.MALAGA_CONTAINERS_GLASS]: 86400,
  [SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS]: 604800,
  [SOURCE_KEYS.AEMET_OBSERVATION]: 3600,
  [SOURCE_KEYS.AEMET_FORECAST]: 21600,
  [SOURCE_KEYS.AEMET_WARNING]: 1800,
};

export const AEMET_DEFAULTS = {
  STATION_ID: '6155A',
  MUNICIPALITY_CODE: '29067',
  WARNING_AREA_CODE: '61',
  RETENTION_DAYS: 90,
} as const;
