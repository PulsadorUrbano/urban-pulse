import { ApiProperty } from '@nestjs/swagger';
import type {
  ContextBlock,
  ContextResponse,
  LastIngestionRunSummary,
  NeighbourhoodContextData,
  PopulationContextData,
  SourceStatusItem,
  SourcesResponse,
  TrafficRestrictionData,
  UrbanFeatureData,
  WeatherContextData,
  WeatherForecastData,
  WeatherObservationData,
  WeatherWarningData,
} from '../../contracts/context-api.contracts.js';
import {
  ALL_SOURCE_KEYS,
  type SourceKey,
  type SourceProvider,
} from '../../contracts/source-keys.js';

export class ContextQueryDto {
  @ApiProperty({
    description: 'Latitud WGS84 consultada.',
    example: 36.7213,
  })
  lat!: number;

  @ApiProperty({
    description: 'Longitud WGS84 consultada.',
    example: -4.4214,
  })
  lon!: number;

  @ApiProperty({
    description: 'Instante temporal consultado en formato ISO-8601 UTC.',
    example: '2026-12-06T10:00:00.000Z',
  })
  at!: string;

  @ApiProperty({
    description: 'Radio de busqueda espacial aplicado en metros.',
    example: 250,
  })
  radius!: number;
}

export class NeighbourhoodContextDataDto implements NeighbourhoodContextData {
  @ApiProperty({
    description: 'Codigo oficial del barrio de Malaga.',
    example: '001',
  })
  code!: string;

  @ApiProperty({
    description: 'Nombre oficial del barrio.',
    example: 'Centro Historico',
  })
  name!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Codigo del distrito municipal al que pertenece el barrio.',
    example: '1',
  })
  districtCode!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nombre del distrito municipal al que pertenece el barrio.',
    example: 'Centro',
  })
  districtName!: string | null;
}

export class PopulationContextDataDto implements PopulationContextData {
  @ApiProperty({
    description: 'Codigo del barrio al que corresponde la estadistica.',
    example: '001',
  })
  neighbourhoodCode!: string;

  @ApiProperty({
    description: 'Anio del padron municipal.',
    example: 2021,
  })
  year!: number;

  @ApiProperty({
    description: 'Poblacion total empadronada en el barrio.',
    example: 4321,
  })
  total!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Poblacion masculina empadronada.',
    example: 2100,
  })
  men!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Poblacion femenina empadronada.',
    example: 2221,
  })
  women!: number | null;
}

export class WeatherObservationDataDto implements WeatherObservationData {
  @ApiProperty({
    description: 'Identificador de la estacion meteorologica AEMET.',
    example: '6155A',
  })
  stationId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nombre de la estacion meteorologica.',
    example: 'MALAGA AEROPUERTO',
  })
  stationName!: string | null;

  @ApiProperty({
    description: 'Instante de la observacion en formato ISO-8601.',
    example: '2026-12-06T09:00:00.000Z',
  })
  observedAt!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Temperatura ambiente en grados Celsius.',
    example: 18.4,
  })
  temperatureC!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Temperatura minima en la ventana de observacion (C).',
    example: 16.2,
  })
  minTemperatureC!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Temperatura maxima en la ventana de observacion (C).',
    example: 19.1,
  })
  maxTemperatureC!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Humedad relativa en porcentaje.',
    example: 62,
  })
  humidityPct!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Precipitacion acumulada en milimetros.',
    example: 0,
  })
  precipitationMm!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Velocidad media del viento en km/h.',
    example: 11.5,
  })
  windSpeedKmh!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Racha maxima de viento en km/h.',
    example: 22.0,
  })
  windGustKmh!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Direccion del viento en grados sexagesimales.',
    example: 145,
  })
  windDirectionDeg!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Presion atmosferica en hectopascales.',
    example: 1018.2,
  })
  pressureHpa!: number | null;
}

export class WeatherForecastDataDto implements WeatherForecastData {
  @ApiProperty({
    description: 'Codigo INE del municipio.',
    example: '29067',
  })
  municipalityCode!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nombre del municipio.',
    example: 'Malaga',
  })
  municipalityName!: string | null;

  @ApiProperty({
    description: 'Instante de emision de la prediccion en ISO-8601.',
    example: '2026-12-06T06:00:00.000Z',
  })
  issuedAt!: string;

  @ApiProperty({
    description: 'Inicio del tramo horario de validez en ISO-8601.',
    example: '2026-12-06T10:00:00.000Z',
  })
  validFrom!: string;

  @ApiProperty({
    description: 'Fin del tramo horario de validez en ISO-8601.',
    example: '2026-12-06T11:00:00.000Z',
  })
  validTo!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Temperatura prevista en grados Celsius.',
    example: 19,
  })
  temperatureC!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Sensacion termica prevista en grados Celsius.',
    example: 19,
  })
  feelsLikeC!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Humedad relativa prevista en porcentaje.',
    example: 58,
  })
  humidityPct!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Precipitacion prevista en milimetros.',
    example: 0,
  })
  precipitationMm!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Probabilidad de precipitacion en porcentaje.',
    example: 10,
  })
  precipitationProbPct!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Velocidad del viento prevista en km/h.',
    example: 15,
  })
  windSpeedKmh!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Direccion cardinal del viento prevista.',
    example: 'SE',
  })
  windDirection!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Codigo de estado del cielo segun AEMET.',
    example: '12',
  })
  skyStateCode!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Descripcion textual del estado del cielo.',
    example: 'Poco nuboso',
  })
  skyStateDescription!: string | null;
}

export class WeatherWarningDataDto implements WeatherWarningData {
  @ApiProperty({
    description: 'Identificador CAP del aviso meteorologico.',
    example: 'urn:oid:2.49.0.1.724.0.2026.12.06.001',
  })
  capIdentifier!: string;

  @ApiProperty({
    description: 'Codigo del area afectada por el aviso.',
    example: '612902',
  })
  areaCode!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nombre del area afectada por el aviso.',
    example: 'Sol y Guadalhorce',
  })
  areaName!: string | null;

  @ApiProperty({
    description: 'Tipo de fenomeno meteorologico adverso.',
    example: 'Lluvias',
  })
  event!: string;

  @ApiProperty({
    description: 'Severidad CAP del aviso.',
    example: 'Moderate',
  })
  severity!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Urgencia CAP del aviso.',
    example: 'Expected',
  })
  urgency!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Certeza CAP del aviso.',
    example: 'Likely',
  })
  certainty!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nivel de aviso AEMET (amarillo, naranja, rojo).',
    example: 'amarillo',
  })
  level!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Titular breve del aviso.',
    example: 'Aviso amarillo por lluvias en Sol y Guadalhorce',
  })
  headline!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Descripcion detallada del aviso.',
    example: 'Precipitacion acumulada en una hora: 15 mm.',
  })
  description!: string | null;

  @ApiProperty({
    description: 'Instante de emision del aviso en ISO-8601.',
    example: '2026-12-06T08:00:00.000Z',
  })
  sentAt!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Instante de entrada en vigor administrativa en ISO-8601.',
    example: '2026-12-06T08:00:00.000Z',
  })
  effectiveAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Instante de inicio del fenomeno en ISO-8601.',
    example: '2026-12-06T09:00:00.000Z',
  })
  onsetAt!: string | null;

  @ApiProperty({
    description: 'Instante de expiracion del aviso en ISO-8601.',
    example: '2026-12-06T18:00:00.000Z',
  })
  expiresAt!: string;
}

export class WeatherContextDataDto implements WeatherContextData {
  @ApiProperty({
    type: () => WeatherObservationDataDto,
    nullable: true,
    description: 'Observacion meteorologica mas cercana al instante consultado.',
  })
  observation!: WeatherObservationDataDto | null;

  @ApiProperty({
    type: () => WeatherForecastDataDto,
    nullable: true,
    description: 'Prediccion horaria aplicable al instante consultado.',
  })
  forecast!: WeatherForecastDataDto | null;

  @ApiProperty({
    type: () => [WeatherWarningDataDto],
    description: 'Avisos meteorologicos activos en la ubicacion y momento indicados.',
  })
  warnings!: readonly WeatherWarningDataDto[];
}

export class TrafficRestrictionDataDto implements TrafficRestrictionData {
  @ApiProperty({
    description: 'Identificador interno UUID de la restriccion.',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  id!: string;

  @ApiProperty({
    description: 'Identificador externo en el portal de datos abiertos de Malaga.',
    example: 'corte-2026-001',
  })
  externalId!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Titulo o motivo resumido del corte de trafico.',
    example: 'Corte por obras en calzada',
  })
  title!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Tipo de restriccion de trafico.',
    example: 'Corte total',
  })
  restrictionType!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Detalle de la afeccion vial.',
    example: 'Carril derecho ocupado',
  })
  affectation!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Calle o via afectada.',
    example: 'Alameda Principal',
  })
  street!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Horario textual de aplicacion de la restriccion.',
    example: '08:00 - 18:00',
  })
  schedule!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Inicio de vigencia en ISO-8601.',
    example: '2026-12-06T07:00:00.000Z',
  })
  startsAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Fin de vigencia en ISO-8601.',
    example: '2026-12-06T17:00:00.000Z',
  })
  endsAt!: string | null;

  @ApiProperty({
    description: 'Distancia desde el punto consultado en metros.',
    example: 42.5,
  })
  distanceMeters!: number;
}

export class UrbanFeatureDataDto implements UrbanFeatureData {
  @ApiProperty({
    description: 'Identificador interno UUID del elemento urbano.',
    example: '550e8400-e29b-41d4-a716-446655440001',
  })
  id!: string;

  @ApiProperty({
    enum: ALL_SOURCE_KEYS,
    description: 'Clave de la fuente de datos origen del elemento.',
    example: 'malaga_containers_rsu',
  })
  sourceKey!: SourceKey;

  @ApiProperty({
    description: 'Identificador externo del elemento en la fuente origen.',
    example: 'rsu-1042',
  })
  externalId!: string;

  @ApiProperty({
    description: 'Tipo normalizado del elemento urbano.',
    example: 'container',
  })
  featureType!: string;

  @ApiProperty({
    description: 'Categoria funcional del elemento.',
    example: 'rsu',
  })
  category!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Nombre o etiqueta del elemento urbano.',
    example: 'Contenedor RSU Centro',
  })
  name!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Direccion postal aproximada del elemento.',
    example: 'Calle Larios, 12',
  })
  address!: string | null;

  @ApiProperty({
    description: 'Latitud WGS84 del elemento.',
    example: 36.7215,
  })
  latitude!: number;

  @ApiProperty({
    description: 'Longitud WGS84 del elemento.',
    example: -4.4216,
  })
  longitude!: number;

  @ApiProperty({
    description: 'Distancia desde el punto consultado en metros.',
    example: 28.3,
  })
  distanceMeters!: number;
}

export class NeighbourhoodContextBlockDto
  implements ContextBlock<NeighbourhoodContextData | null>
{
  @ApiProperty({
    type: () => NeighbourhoodContextDataDto,
    nullable: true,
    description: 'Barrio que cubre las coordenadas consultadas, o null si aun no hay cartografia.',
  })
  data!: NeighbourhoodContextDataDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Fecha de vigencia de los datos de barrios en ISO-8601.',
    example: '2026-12-01T00:00:00.000Z',
  })
  dataAsOf!: string | null;

  @ApiProperty({
    description: 'Indica si la fuente de barrios se considera desactualizada.',
    example: false,
  })
  stale!: boolean;

  @ApiProperty({
    description: 'Atribucion legal de la fuente de datos.',
    example: 'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
  })
  attribution!: string;
}

export class PopulationContextBlockDto
  implements ContextBlock<PopulationContextData | null>
{
  @ApiProperty({
    type: () => PopulationContextDataDto,
    nullable: true,
    description: 'Ultimo dato de poblacion disponible para el barrio consultado.',
  })
  data!: PopulationContextDataDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Fecha de vigencia de los datos demograficos en ISO-8601.',
    example: '2026-01-01T00:00:00.000Z',
  })
  dataAsOf!: string | null;

  @ApiProperty({
    description: 'Indica si la fuente de poblacion se considera desactualizada.',
    example: false,
  })
  stale!: boolean;

  @ApiProperty({
    description: 'Atribucion legal de la fuente de datos.',
    example: 'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
  })
  attribution!: string;
}

export class WeatherContextBlockDto implements ContextBlock<WeatherContextData> {
  @ApiProperty({
    type: () => WeatherContextDataDto,
    description: 'Observacion, prediccion horaria y avisos activos de AEMET.',
  })
  data!: WeatherContextDataDto;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Instante mas reciente entre los datos meteorologicos disponibles.',
    example: '2026-12-06T09:00:00.000Z',
  })
  dataAsOf!: string | null;

  @ApiProperty({
    description: 'Indica si alguna de las fuentes meteorologicas AEMET esta desactualizada.',
    example: false,
  })
  stale!: boolean;

  @ApiProperty({
    description: 'Atribucion legal de los datos meteorologicos.',
    example: 'Agencia Estatal de Meteorología (AEMET) - AEMET OpenData',
  })
  attribution!: string;
}

export class TrafficRestrictionsContextBlockDto
  implements ContextBlock<readonly TrafficRestrictionData[]>
{
  @ApiProperty({
    type: () => [TrafficRestrictionDataDto],
    description: 'Cortes y restricciones de trafico activos dentro del radio consultado.',
  })
  data!: readonly TrafficRestrictionDataDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Fecha de vigencia de los datos de cortes de trafico en ISO-8601.',
    example: '2026-12-06T08:00:00.000Z',
  })
  dataAsOf!: string | null;

  @ApiProperty({
    description: 'Indica si la fuente de cortes de trafico esta desactualizada.',
    example: false,
  })
  stale!: boolean;

  @ApiProperty({
    description: 'Atribucion legal de la fuente de datos.',
    example: 'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
  })
  attribution!: string;
}

export class UrbanFeaturesContextBlockDto
  implements ContextBlock<readonly UrbanFeatureData[]>
{
  @ApiProperty({
    type: () => [UrbanFeatureDataDto],
    description: 'Elementos urbanos cercanos (contenedores y fuentes de agua) dentro del radio consultado.',
  })
  data!: readonly UrbanFeatureDataDto[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Fecha mas reciente de vigencia entre los elementos urbanos o sus fuentes.',
    example: '2026-12-06T06:00:00.000Z',
  })
  dataAsOf!: string | null;

  @ApiProperty({
    description: 'Indica si alguna fuente habilitada de elementos urbanos esta desactualizada.',
    example: false,
  })
  stale!: boolean;

  @ApiProperty({
    description: 'Atribucion legal de las fuentes de elementos urbanos.',
    example: 'Ayuntamiento de Málaga - Portal de Datos Abiertos (CC BY 4.0)',
  })
  attribution!: string;
}

export class ContextResponseDto implements ContextResponse {
  @ApiProperty({
    type: () => ContextQueryDto,
    description: 'Parametros normalizados con los que se resolvio la consulta.',
  })
  query!: ContextQueryDto;

  @ApiProperty({
    type: () => NeighbourhoodContextBlockDto,
    description: 'Bloque de barrio y distrito municipal.',
  })
  neighbourhood!: NeighbourhoodContextBlockDto;

  @ApiProperty({
    type: () => PopulationContextBlockDto,
    description: 'Bloque de estadisticas demograficas del barrio.',
  })
  population!: PopulationContextBlockDto;

  @ApiProperty({
    type: () => WeatherContextBlockDto,
    description: 'Bloque de informacion meteorologica AEMET.',
  })
  weather!: WeatherContextBlockDto;

  @ApiProperty({
    type: () => TrafficRestrictionsContextBlockDto,
    description: 'Bloque de cortes y restricciones de trafico cercanos.',
  })
  trafficRestrictions!: TrafficRestrictionsContextBlockDto;

  @ApiProperty({
    type: () => UrbanFeaturesContextBlockDto,
    description: 'Bloque de elementos urbanos cercanos.',
  })
  urbanFeatures!: UrbanFeaturesContextBlockDto;
}

export class LastIngestionRunSummaryDto implements LastIngestionRunSummary {
  @ApiProperty({
    description: 'Identificador UUID de la ejecucion de ingesta.',
    example: '550e8400-e29b-41d4-a716-446655440010',
  })
  id!: string;

  @ApiProperty({
    description: 'Disparador de la ejecucion (startup, schedule o manual).',
    example: 'schedule',
  })
  trigger!: string;

  @ApiProperty({
    description: 'Estado final o actual de la ejecucion.',
    example: 'success',
  })
  status!: string;

  @ApiProperty({
    description: 'Instante de inicio de la ejecucion en ISO-8601.',
    example: '2026-12-06T09:00:00.000Z',
  })
  startedAt!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Instante de finalizacion en ISO-8601.',
    example: '2026-12-06T09:00:02.150Z',
  })
  finishedAt!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Duracion de la ejecucion en milisegundos.',
    example: 2150,
  })
  durationMs!: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Codigo HTTP devuelto por el portal externo.',
    example: 200,
  })
  httpStatus!: number | null;

  @ApiProperty({
    description: 'Numero de intentos realizados.',
    example: 1,
  })
  attempts!: number;

  @ApiProperty({
    description: 'Numero de registros leidos de la fuente.',
    example: 312,
  })
  recordsRead!: number;

  @ApiProperty({
    description: 'Numero de registros persistidos en base de datos.',
    example: 312,
  })
  recordsWritten!: number;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Fecha de vigencia de los datos ingeridos en ISO-8601.',
    example: '2026-12-06T09:00:00.000Z',
  })
  dataAsOf!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Mensaje de error si la ejecucion fallo.',
    example: null,
  })
  errorMessage!: string | null;
}

export class SourceStatusItemDto implements SourceStatusItem {
  @ApiProperty({
    enum: ALL_SOURCE_KEYS,
    description: 'Identificador unico de la fuente de datos.',
    example: 'aemet_observation',
  })
  sourceKey!: SourceKey;

  @ApiProperty({
    enum: ['malaga_open_data', 'aemet'],
    description: 'Proveedor de la fuente de datos.',
    example: 'aemet',
  })
  provider!: SourceProvider;

  @ApiProperty({
    description: 'Nombre legible de la fuente de datos.',
    example: 'Observacion meteorologica AEMET (estacion 6155A)',
  })
  name!: string;

  @ApiProperty({
    description: 'Indica si la ingesta automatica esta habilitada para esta fuente.',
    example: true,
  })
  enabled!: boolean;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Intervalo de refresco configurado en segundos, o null si es manual.',
    example: 3600,
  })
  refreshIntervalSeconds!: number | null;

  @ApiProperty({
    description: 'Texto de atribucion legal de la fuente.',
    example: 'Agencia Estatal de Meteorología (AEMET) - AEMET OpenData',
  })
  attribution!: string;

  @ApiProperty({
    description: 'Licencia aplicable a los datos de la fuente.',
    example: 'Nota legal AEMET OpenData',
  })
  license!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Estado de la ultima ejecucion completada.',
    example: 'success',
  })
  lastStatus!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Instante de la ultima ingesta exitosa en ISO-8601.',
    example: '2026-12-06T09:00:02.150Z',
  })
  lastSuccessAt!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Fecha de vigencia de los ultimos datos ingeridos en ISO-8601.',
    example: '2026-12-06T09:00:00.000Z',
  })
  dataAsOf!: string | null;

  @ApiProperty({
    description: 'Indica si la fuente se considera desactualizada.',
    example: false,
  })
  stale!: boolean;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Ultimo error registrado para esta fuente.',
    example: null,
  })
  lastError!: string | null;

  @ApiProperty({
    type: () => LastIngestionRunSummaryDto,
    nullable: true,
    description: 'Resumen de la ultima ejecucion de ingesta registrada.',
  })
  lastRun!: LastIngestionRunSummaryDto | null;
}

export class SourcesResponseDto implements SourcesResponse {
  @ApiProperty({
    description: 'Instante de generacion del informe de fuentes en ISO-8601.',
    example: '2026-12-06T10:00:00.000Z',
  })
  generatedAt!: string;

  @ApiProperty({
    type: () => [SourceStatusItemDto],
    description: 'Estado detallado de todas las fuentes de datos registradas.',
  })
  sources!: readonly SourceStatusItemDto[];
}
