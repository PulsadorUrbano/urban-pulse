import { BadRequestException } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import { ContextController } from '../../src/context/context.controller.js';
import { ContextModule } from '../../src/context/context.module.js';
import { ContextService } from '../../src/context/context.service.js';
import {
  ALL_SOURCE_KEYS,
  DATA_ATTRIBUTIONS,
  DATA_LICENSES,
  DEFAULT_REFRESH_INTERVALS_SECONDS,
  SOURCE_KEYS,
  WEATHER_SOURCE_KEYS,
  type SourceKey,
} from '../../src/contracts/source-keys.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

interface MockDataSourceRecord {
  sourceKey: SourceKey;
  provider: 'malaga_open_data' | 'aemet';
  name: string;
  enabled: boolean;
  refreshIntervalSeconds: number | null;
  attribution: string;
  license: string;
  lastStatus: string | null;
  lastSuccessAt: Date | null;
  lastDataAsOf: Date | null;
  lastError: string | null;
}

function buildHealthyDataSources(now: Date): MockDataSourceRecord[] {
  const recentSuccess = new Date(now.getTime() - 10 * 60 * 1000);
  const recentData = new Date(now.getTime() - 15 * 60 * 1000);

  return ALL_SOURCE_KEYS.map((sourceKey) => {
    const isAemet = WEATHER_SOURCE_KEYS.includes(sourceKey);
    return {
      sourceKey,
      provider: isAemet ? 'aemet' : 'malaga_open_data',
      name: `Fuente ${sourceKey}`,
      enabled: true,
      refreshIntervalSeconds: DEFAULT_REFRESH_INTERVALS_SECONDS[sourceKey],
      attribution: isAemet
        ? DATA_ATTRIBUTIONS.AEMET
        : DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
      license: isAemet
        ? DATA_LICENSES.AEMET_OPENDATA
        : DATA_LICENSES.CC_BY_4_0,
      lastStatus: 'success',
      lastSuccessAt: recentSuccess,
      lastDataAsOf: recentData,
      lastError: null,
    };
  });
}

function createPrismaMock() {
  return {
    $queryRaw: vi.fn(),
    dataSource: {
      findMany: vi.fn(),
    },
    populationStat: {
      findFirst: vi.fn(),
    },
    weatherForecast: {
      findFirst: vi.fn(),
    },
  };
}

describe('ContextService', () => {
  const now = new Date('2026-12-06T10:00:00.000Z');
  const queryAt = new Date('2026-12-06T10:00:00.000Z');

  it('devuelve el contexto completo con todos los bloques poblados y metadatos de frescura', async () => {
    const prismaMock = createPrismaMock();
    const sources = buildHealthyDataSources(now);

    const neighbourhoodDataAsOf = new Date('2026-12-05T12:00:00.000Z');
    const populationDataAsOf = new Date('2026-12-01T00:00:00.000Z');
    const observationAt = new Date('2026-12-06T09:50:00.000Z');
    const forecastIssuedAt = new Date('2026-12-06T06:00:00.000Z');
    const warningSentAt = new Date('2026-12-06T08:00:00.000Z');
    const warningExpiresAt = new Date('2026-12-06T18:00:00.000Z');
    const trafficDataAsOf = new Date('2026-12-06T09:55:00.000Z');
    const featureDataAsOf = new Date('2026-12-06T09:58:00.000Z');

    prismaMock.dataSource.findMany.mockResolvedValue(sources);
    prismaMock.populationStat.findFirst.mockResolvedValue({
      id: 'pop-1',
      neighbourhoodCode: '001',
      year: 2021,
      totalPopulation: 4321,
      menPopulation: 2100,
      womenPopulation: 2221,
      dataAsOf: populationDataAsOf,
      updatedAt: populationDataAsOf,
    });
    prismaMock.weatherForecast.findFirst.mockResolvedValue({
      id: 'fc-1',
      municipalityCode: '29067',
      municipalityName: 'Malaga',
      issuedAt: forecastIssuedAt,
      validFrom: new Date('2026-12-06T10:00:00.000Z'),
      validTo: new Date('2026-12-06T11:00:00.000Z'),
      temperatureC: 19,
      feelsLikeC: 19,
      humidityPct: 58,
      precipitationMm: 0,
      precipitationProbPct: 10,
      windSpeedKmh: 15,
      windDirection: 'SE',
      skyStateCode: '12',
      skyStateDescription: 'Poco nuboso',
    });

    prismaMock.$queryRaw
      // 1. Neighbourhood
      .mockResolvedValueOnce([
        {
          code: '001',
          name: 'Centro Historico',
          districtCode: '1',
          districtName: 'Centro',
          dataAsOf: neighbourhoodDataAsOf,
        },
      ])
      // 2. Weather observation
      .mockResolvedValueOnce([
        {
          stationId: '6155A',
          stationName: 'MALAGA AEROPUERTO',
          observedAt: observationAt,
          temperatureC: 18.4,
          minTemperatureC: 16.2,
          maxTemperatureC: 19.1,
          humidityPct: 62,
          precipitationMm: 0,
          windSpeedKmh: 11.5,
          windGustKmh: 22.0,
          windDirectionDeg: 145,
          pressureHpa: 1018.2,
        },
      ])
      // 3. Weather warnings
      .mockResolvedValueOnce([
        {
          capIdentifier: 'urn:oid:aemet:1',
          areaCode: '612902',
          areaName: 'Sol y Guadalhorce',
          event: 'Lluvias',
          severity: 'Moderate',
          urgency: 'Expected',
          certainty: 'Likely',
          level: 'amarillo',
          headline: 'Aviso amarillo por lluvias',
          description: 'Acumulados de 15 mm en una hora.',
          sentAt: warningSentAt,
          effectiveAt: warningSentAt,
          onsetAt: new Date('2026-12-06T09:00:00.000Z'),
          expiresAt: warningExpiresAt,
        },
      ])
      // 4. Traffic restrictions
      .mockResolvedValueOnce([
        {
          id: 'tr-1',
          externalId: 'corte-001',
          title: 'Corte por obras',
          restrictionType: 'Corte total',
          affectation: 'Calzada cerrada',
          street: 'Alameda Principal',
          schedule: '08:00 - 18:00',
          startsAt: new Date('2026-12-06T07:00:00.000Z'),
          endsAt: new Date('2026-12-06T17:00:00.000Z'),
          dataAsOf: trafficDataAsOf,
          distanceMeters: 42.5,
        },
      ])
      // 5. Urban features
      .mockResolvedValueOnce([
        {
          id: 'uf-1',
          sourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
          externalId: 'rsu-1042',
          featureType: 'container',
          category: 'rsu',
          name: 'Contenedor RSU Centro',
          address: 'Calle Larios, 12',
          latitude: 36.7215,
          longitude: -4.4216,
          dataAsOf: featureDataAsOf,
          distanceMeters: 28.3,
        },
      ]);

    const service = new ContextService(prismaMock as unknown as PrismaService);
    const result = await service.getContext(
      { lat: 36.7213, lon: -4.4214, at: queryAt, radius: 250 },
      now,
    );

    const warningsQueryCall = prismaMock.$queryRaw.mock.calls[2];
    const warningsSql = Array.isArray(warningsQueryCall?.[0])
      ? (warningsQueryCall[0] as readonly string[]).join('?')
      : '';
    expect(warningsSql).toContain("msg_type IN ('Alert', 'Update')");
    expect(warningsSql).toContain('(superseded_at IS NULL OR superseded_at >');
    expect(warningsSql).toContain('sent_at <=');

    expect(result.query).toEqual({
      lat: 36.7213,
      lon: -4.4214,
      at: queryAt.toISOString(),
      radius: 250,
    });

    expect(result.neighbourhood).toEqual({
      data: {
        code: '001',
        name: 'Centro Historico',
        districtCode: '1',
        districtName: 'Centro',
      },
      dataAsOf: new Date(now.getTime() - 15 * 60 * 1000).toISOString(),
      stale: false,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });

    expect(result.population).toEqual({
      data: {
        neighbourhoodCode: '001',
        year: 2021,
        total: 4321,
        men: 2100,
        women: 2221,
      },
      dataAsOf: new Date(now.getTime() - 15 * 60 * 1000).toISOString(),
      stale: false,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });

    expect(result.weather.stale).toBe(false);
    expect(result.weather.attribution).toBe(DATA_ATTRIBUTIONS.AEMET);
    expect(result.weather.dataAsOf).toBe(observationAt.toISOString());
    expect(result.weather.data.observation?.stationId).toBe('6155A');
    expect(result.weather.data.observation?.temperatureC).toBe(18.4);
    expect(result.weather.data.forecast?.municipalityCode).toBe('29067');
    expect(result.weather.data.warnings).toHaveLength(1);
    expect(result.weather.data.warnings[0]?.capIdentifier).toBe('urn:oid:aemet:1');

    expect(result.trafficRestrictions.stale).toBe(false);
    expect(result.trafficRestrictions.dataAsOf).toBe(
      trafficDataAsOf.toISOString(),
    );
    expect(result.trafficRestrictions.data).toHaveLength(1);
    expect(result.trafficRestrictions.data[0]?.distanceMeters).toBe(42.5);

    expect(result.urbanFeatures.stale).toBe(false);
    expect(result.urbanFeatures.dataAsOf).toBe(featureDataAsOf.toISOString());
    expect(result.urbanFeatures.data).toHaveLength(1);
    expect(result.urbanFeatures.data[0]?.sourceKey).toBe(
      SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
    );
    expect(result.urbanFeatures.data[0]?.latitude).toBe(36.7215);
    expect(result.urbanFeatures.data[0]?.longitude).toBe(-4.4216);
  });

  it('lanza 400 BadRequestException si las coordenadas estan fuera de Malaga y existen poligonos de barrios', async () => {
    const prismaMock = createPrismaMock();

    prismaMock.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ hasAny: true }]);

    const service = new ContextService(prismaMock as unknown as PrismaService);

    await expect(
      service.getContext(
        { lat: 40.4168, lon: -3.7038, at: queryAt, radius: 250 },
        now,
      ),
    ).rejects.toThrow(
      new BadRequestException(
        'Las coordenadas indicadas estan fuera del termino municipal de Malaga.',
      ),
    );

    expect(prismaMock.dataSource.findMany).not.toHaveBeenCalled();
    expect(prismaMock.populationStat.findFirst).not.toHaveBeenCalled();
  });

  it('lanza 400 BadRequestException si la tabla de barrios esta vacia y las coordenadas salen del bbox de Malaga', async () => {
    const prismaMock = createPrismaMock();

    prismaMock.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ hasAny: false }]);

    const service = new ContextService(prismaMock as unknown as PrismaService);

    await expect(
      service.getContext(
        { lat: 40.4168, lon: -3.7038, at: queryAt, radius: 250 },
        now,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prismaMock.dataSource.findMany).not.toHaveBeenCalled();
  });

  it('permite responder con datos parciales o vacios sin lanzar error cuando las fuentes aun no tienen registros', async () => {
    const prismaMock = createPrismaMock();

    prismaMock.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ hasAny: false }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    prismaMock.dataSource.findMany.mockResolvedValue([]);
    prismaMock.weatherForecast.findFirst.mockResolvedValue(null);

    const service = new ContextService(prismaMock as unknown as PrismaService);
    const result = await service.getContext(
      { lat: 36.7213, lon: -4.4214, at: queryAt, radius: 250 },
      now,
    );

    expect(prismaMock.populationStat.findFirst).not.toHaveBeenCalled();

    expect(result.neighbourhood).toEqual({
      data: null,
      dataAsOf: null,
      stale: true,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });
    expect(result.population).toEqual({
      data: null,
      dataAsOf: null,
      stale: true,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });
    expect(result.weather).toEqual({
      data: {
        observation: null,
        forecast: null,
        warnings: [],
      },
      dataAsOf: null,
      stale: true,
      attribution: DATA_ATTRIBUTIONS.AEMET,
    });
    expect(result.trafficRestrictions).toEqual({
      data: [],
      dataAsOf: null,
      stale: true,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });
    expect(result.urbanFeatures).toEqual({
      data: [],
      dataAsOf: null,
      stale: true,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });
  });

  it('propaga stale=true cuando falla una fuente AEMET o una fuente habilitada de elementos urbanos, ignorando deshabilitadas', async () => {
    const prismaMock = createPrismaMock();
    const sources = buildHealthyDataSources(now).map((source) => {
      if (source.sourceKey === SOURCE_KEYS.AEMET_WARNING) {
        return {
          ...source,
          lastStatus: 'failed',
          lastError: 'HTTP 503 AEMET',
        };
      }
      if (source.sourceKey === SOURCE_KEYS.MALAGA_CONTAINERS_GLASS) {
        return {
          ...source,
          enabled: false,
          lastStatus: 'failed',
          lastSuccessAt: null,
        };
      }
      return source;
    });

    prismaMock.dataSource.findMany.mockResolvedValue(sources);
    prismaMock.populationStat.findFirst.mockResolvedValue(null);
    prismaMock.weatherForecast.findFirst.mockResolvedValue(null);
    prismaMock.$queryRaw
      .mockResolvedValueOnce([
        {
          code: '002',
          name: 'Soho',
          districtCode: '1',
          districtName: 'Centro',
          dataAsOf: new Date('2026-12-06T09:00:00.000Z'),
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const service = new ContextService(prismaMock as unknown as PrismaService);
    const result = await service.getContext(
      { lat: 36.716, lon: -4.423, at: queryAt, radius: 250 },
      now,
    );

    expect(result.neighbourhood.stale).toBe(false);
    expect(result.population.stale).toBe(false);
    expect(result.weather.stale).toBe(true);
    expect(result.trafficRestrictions.stale).toBe(false);
    expect(result.urbanFeatures.stale).toBe(false);

    const staleUrbanSources = sources.map((source) => {
      if (source.sourceKey === SOURCE_KEYS.MALAGA_CONTAINERS_RSU) {
        return {
          ...source,
          lastSuccessAt: new Date(now.getTime() - 200_000 * 1000),
        };
      }
      return source;
    });

    prismaMock.dataSource.findMany.mockResolvedValue(staleUrbanSources);
    prismaMock.$queryRaw
      .mockResolvedValueOnce([
        {
          code: '002',
          name: 'Soho',
          districtCode: '1',
          districtName: 'Centro',
          dataAsOf: new Date('2026-12-06T09:00:00.000Z'),
        },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    const secondResult = await service.getContext(
      { lat: 36.716, lon: -4.423, at: queryAt, radius: 250 },
      now,
    );
    expect(secondResult.urbanFeatures.stale).toBe(true);
  });

  it('devuelve el estado y frescura de todas las fuentes en getSources con su ultima ejecucion', async () => {
    const prismaMock = createPrismaMock();
    const runStart = new Date('2026-12-06T09:00:00.000Z');
    const runEnd = new Date('2026-12-06T09:00:02.500Z');
    const dataAsOf = new Date('2026-12-06T09:00:00.000Z');

    prismaMock.dataSource.findMany.mockResolvedValue([
      {
        sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
        provider: 'aemet',
        name: 'Observacion AEMET',
        enabled: true,
        refreshIntervalSeconds: 3600,
        attribution: DATA_ATTRIBUTIONS.AEMET,
        license: DATA_LICENSES.AEMET_OPENDATA,
        lastStatus: 'success',
        lastSuccessAt: runEnd,
        lastDataAsOf: dataAsOf,
        lastError: null,
        runs: [
          {
            id: 'run-1',
            trigger: 'schedule',
            status: 'success',
            startedAt: runStart,
            finishedAt: runEnd,
            durationMs: 2500,
            httpStatus: 200,
            attempts: 1,
            recordsRead: 24,
            recordsWritten: 24,
            dataAsOf,
            errorMessage: null,
          },
        ],
      },
      {
        sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
        provider: 'malaga_open_data',
        name: 'Padron por barrios',
        enabled: true,
        refreshIntervalSeconds: null,
        attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
        license: DATA_LICENSES.CC_BY_4_0,
        lastStatus: 'failed',
        lastSuccessAt: null,
        lastDataAsOf: null,
        lastError: 'Error de red',
        runs: [],
      },
    ]);

    const service = new ContextService(prismaMock as unknown as PrismaService);
    const response = await service.getSources(now);

    expect(response.generatedAt).toBe(now.toISOString());
    expect(response.sources).toHaveLength(2);

    expect(response.sources[0]).toEqual({
      sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
      provider: 'aemet',
      name: 'Observacion AEMET',
      enabled: true,
      refreshIntervalSeconds: 3600,
      attribution: DATA_ATTRIBUTIONS.AEMET,
      license: DATA_LICENSES.AEMET_OPENDATA,
      lastStatus: 'success',
      lastSuccessAt: runEnd.toISOString(),
      dataAsOf: dataAsOf.toISOString(),
      stale: false,
      lastError: null,
      lastRun: {
        id: 'run-1',
        trigger: 'schedule',
        status: 'success',
        startedAt: runStart.toISOString(),
        finishedAt: runEnd.toISOString(),
        durationMs: 2500,
        httpStatus: 200,
        attempts: 1,
        recordsRead: 24,
        recordsWritten: 24,
        dataAsOf: dataAsOf.toISOString(),
        errorMessage: null,
      },
    });

    expect(response.sources[1]).toEqual({
      sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
      provider: 'malaga_open_data',
      name: 'Padron por barrios',
      enabled: true,
      refreshIntervalSeconds: null,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
      license: DATA_LICENSES.CC_BY_4_0,
      lastStatus: 'failed',
      lastSuccessAt: null,
      dataAsOf: null,
      stale: true,
      lastError: 'Error de red',
      lastRun: null,
    });
  });

  it('delega correctamente desde ContextController validando parametros de consulta', async () => {
    const prismaMock = createPrismaMock();
    prismaMock.dataSource.findMany.mockResolvedValue([]);
    const service = new ContextService(prismaMock as unknown as PrismaService);
    const getContextSpy = vi.spyOn(service, 'getContext').mockResolvedValue({
      query: {
        lat: 36.7213,
        lon: -4.4214,
        at: queryAt.toISOString(),
        radius: 300,
      },
      neighbourhood: {
        data: null,
        dataAsOf: null,
        stale: true,
        attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
      },
      population: {
        data: null,
        dataAsOf: null,
        stale: true,
        attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
      },
      weather: {
        data: { observation: null, forecast: null, warnings: [] },
        dataAsOf: null,
        stale: true,
        attribution: DATA_ATTRIBUTIONS.AEMET,
      },
      trafficRestrictions: {
        data: [],
        dataAsOf: null,
        stale: true,
        attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
      },
      urbanFeatures: {
        data: [],
        dataAsOf: null,
        stale: true,
        attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
      },
    });

    const controller = new ContextController(service);

    await controller.getContext(
      '36.7213',
      '-4.4214',
      '2026-12-06T10:00:00.000Z',
      '300',
    );
    expect(getContextSpy).toHaveBeenCalledWith({
      lat: 36.7213,
      lon: -4.4214,
      at: queryAt,
      radius: 300,
    });

    await expect(
      controller.getContext('invalida', '-4.4214'),
    ).rejects.toThrow(BadRequestException);

    const sourcesResponse = await controller.getSources();
    expect(sourcesResponse.sources).toEqual([]);
  });

  it('genera el documento OpenAPI de Swagger con los endpoints /v1/context y /v1/sources', async () => {
    const prismaMock = createPrismaMock();
    const moduleRef = await Test.createTestingModule({
      imports: [ContextModule],
    })
      .useMocker((token) => {
        if (token === PrismaService) {
          return prismaMock;
        }
        return undefined;
      })
      .compile();

    const app = moduleRef.createNestApplication();
    const config = new DocumentBuilder()
      .setTitle('Context Service')
      .setVersion('1.0')
      .build();
    const document = SwaggerModule.createDocument(app, config);

    expect(document.paths['/v1/context']?.get).toBeDefined();
    expect(document.paths['/v1/sources']?.get).toBeDefined();
    expect(document.components?.schemas?.['ContextResponseDto']).toBeDefined();
    expect(document.components?.schemas?.['SourcesResponseDto']).toBeDefined();

    await app.close();
  });
});
