import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import {
  ALL_SOURCE_KEYS,
  DATA_ATTRIBUTIONS,
  DEFAULT_SOURCE_URLS,
  SOURCE_KEYS,
  type ContextResponse,
  type HttpFetchOptions,
  type HttpFetchResult,
  type HttpFetcher,
  type SourcesResponse,
} from '../../src/contracts/index.js';
import {
  HttpDownloadError,
  HttpDownloadService,
  IngestionOrchestratorService,
} from '../../src/ingestion/index.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

const AEMET_DATA_URLS = {
  OBSERVATION: 'https://opendata.aemet.es/opendata/sh/e2e-observation-6155A',
  FORECAST: 'https://opendata.aemet.es/opendata/sh/e2e-forecast-29067',
  WARNING: 'https://opendata.aemet.es/opendata/sh/e2e-warnings-area-61',
} as const;

const QUERY_LAT = 36.7213;
const QUERY_LON = -4.4214;
const QUERY_AT = '2026-12-06T09:30:00.000Z';
const QUERY_RADIUS = 1000;

interface HealthBody {
  readonly status: string;
  readonly database: string;
  readonly timestamp: string;
}

interface OpenApiDocumentBody {
  readonly openapi: string;
  readonly paths: Readonly<Record<string, unknown>>;
}

type FixtureStubMode = {
  trafficXmlException: boolean;
  aemetObservation503: boolean;
  warningPayloadOverride: Buffer | null;
  warningContentType: string;
};

function createJsonEnvelope(datosUrl: string): Buffer {
  return Buffer.from(
    JSON.stringify({
      estado: 200,
      descripcion: 'exito',
      datos: datosUrl,
    }),
    'utf8',
  );
}

function buildOkResult(
  url: string,
  buffer: Buffer,
  contentType: string,
): HttpFetchResult {
  return {
    buffer,
    status: 200,
    contentType,
    attempts: 1,
    lastModified: null,
    etag: null,
    finalUrl: url,
  };
}

function createFixtureHttpStub(mode: FixtureStubMode): HttpFetcher {
  const barriosGeoJson = readFileSync(
    resolve('test/fixtures/malaga-territorial/barrios-sample.geojson'),
  );
  const padronCsv = readFileSync(
    resolve('test/fixtures/malaga-territorial/padron-2021-sample.csv'),
  );
  const cortesGeoJson = readFileSync(
    resolve('test/fixtures/malaga-urban/da_cortesTrafico-sample.geojson'),
  );
  const vidrioGeoJson = readFileSync(
    resolve(
      'test/fixtures/malaga-urban/da_amb_contenedoresvidrio-sample.geojson',
    ),
  );
  const fuentesGeoJson = readFileSync(
    resolve('test/fixtures/malaga-urban/da_medioAmbiente_fuentes-sample.geojson'),
  );
  const serviceExceptionXml = readFileSync(
    resolve('test/fixtures/malaga-urban/service-exception-rsu.xml'),
  );
  const aemetObservationJson = readFileSync(
    resolve('test/fixtures/aemet/observation-6155A.iso8859-15.json'),
  );
  const aemetForecastJson = readFileSync(
    resolve('test/fixtures/aemet/forecast-29067.json'),
  );
  const aemetWarningsTarGz = readFileSync(
    resolve('test/fixtures/aemet/warnings-area-61.tar.gz'),
  );

  return {
    async fetchBuffer(options: HttpFetchOptions): Promise<HttpFetchResult> {
      const { url } = options;

      if (url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_NEIGHBOURHOODS]) {
        return buildOkResult(url, barriosGeoJson, 'application/geo+json');
      }

      if (url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_POPULATION]) {
        return buildOkResult(url, padronCsv, 'text/csv; charset=utf-8');
      }

      if (
        url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS]
      ) {
        if (mode.trafficXmlException) {
          return buildOkResult(
            url,
            serviceExceptionXml,
            'application/vnd.ogc.se_xml',
          );
        }
        return buildOkResult(url, cortesGeoJson, 'application/geo+json');
      }

      if (
        url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_CONTAINERS_GLASS] ||
        url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_CONTAINERS_RSU] ||
        url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING] ||
        url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_CONTAINERS_PAPER]
      ) {
        return buildOkResult(url, vidrioGeoJson, 'application/geo+json');
      }

      if (url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS]) {
        return buildOkResult(url, fuentesGeoJson, 'application/geo+json');
      }

      if (url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_OBSERVATION]) {
        if (mode.aemetObservation503) {
          throw new HttpDownloadError(
            `Respuesta HTTP 503 al descargar ${url}`,
            {
              statusCode: 503,
              attempts: 4,
              url,
              retryable: true,
            },
          );
        }
        return buildOkResult(
          url,
          createJsonEnvelope(AEMET_DATA_URLS.OBSERVATION),
          'application/json',
        );
      }

      if (url === AEMET_DATA_URLS.OBSERVATION) {
        return buildOkResult(
          url,
          aemetObservationJson,
          'application/json; charset=ISO-8859-15',
        );
      }

      if (url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_FORECAST]) {
        return buildOkResult(
          url,
          createJsonEnvelope(AEMET_DATA_URLS.FORECAST),
          'application/json',
        );
      }

      if (url === AEMET_DATA_URLS.FORECAST) {
        return buildOkResult(
          url,
          aemetForecastJson,
          'application/json; charset=UTF-8',
        );
      }

      if (url === DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING]) {
        return buildOkResult(
          url,
          createJsonEnvelope(AEMET_DATA_URLS.WARNING),
          'application/json',
        );
      }

      if (url === AEMET_DATA_URLS.WARNING) {
        if (mode.warningPayloadOverride !== null) {
          return buildOkResult(
            url,
            mode.warningPayloadOverride,
            mode.warningContentType,
          );
        }
        return buildOkResult(url, aemetWarningsTarGz, 'application/gzip');
      }

      throw new Error(`URL no contemplada en el stub E2E: ${url}`);
    },
  };
}

async function resetDatabaseState(prisma: PrismaService): Promise<void> {
  await prisma.$transaction([
    prisma.ingestionRun.deleteMany(),
    prisma.populationStat.deleteMany(),
    prisma.weatherObservation.deleteMany(),
    prisma.weatherForecast.deleteMany(),
    prisma.weatherWarning.deleteMany(),
    prisma.trafficRestriction.deleteMany(),
    prisma.urbanFeature.deleteMany(),
    prisma.neighbourhood.deleteMany(),
    prisma.dataSource.updateMany({
      data: {
        lastStatus: null,
        lastSuccessAt: null,
        lastDataAsOf: null,
        lastContentHash: null,
        lastError: null,
      },
    }),
  ]);
}

describe('ContextService E2E contra PostGIS real', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orchestrator: IngestionOrchestratorService;

  const stubMode: FixtureStubMode = {
    trafficXmlException: false,
    aemetObservation503: false,
    warningPayloadOverride: null,
    warningContentType: 'application/gzip',
  };

  let originalSchedulerEnabled: string | undefined;
  let originalAemetApiKey: string | undefined;
  let originalRetentionDays: string | undefined;

  beforeAll(async () => {
    originalSchedulerEnabled = process.env['INGESTION_SCHEDULER_ENABLED'];
    originalAemetApiKey = process.env['AEMET_API_KEY'];
    originalRetentionDays = process.env['WEATHER_RETENTION_DAYS'];

    process.env['INGESTION_SCHEDULER_ENABLED'] = 'false';
    process.env['AEMET_API_KEY'] = 'test-aemet-key';
    process.env['WEATHER_RETENTION_DAYS'] = '3650';

    const fixtureStub = createFixtureHttpStub(stubMode);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(HttpDownloadService)
      .useValue(fixtureStub)
      .compile();

    app = moduleRef.createNestApplication();

    const openApiConfig = new DocumentBuilder()
      .setTitle('Urban Pulse Context Service API')
      .setDescription(
        'Microservicio de contexto urbano y meteorologico de Malaga (datos abiertos de Malaga y AEMET OpenData).',
      )
      .setVersion('1.0')
      .addTag('Salud')
      .addTag('Contexto')
      .build();

    const documentFactory = () =>
      SwaggerModule.createDocument(app, openApiConfig);
    SwaggerModule.setup('docs', app, documentFactory);

    await app.init();

    prisma = app.get(PrismaService);
    orchestrator = app.get(IngestionOrchestratorService);

    await resetDatabaseState(prisma);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }

    if (originalSchedulerEnabled === undefined) {
      delete process.env['INGESTION_SCHEDULER_ENABLED'];
    } else {
      process.env['INGESTION_SCHEDULER_ENABLED'] = originalSchedulerEnabled;
    }

    if (originalAemetApiKey === undefined) {
      delete process.env['AEMET_API_KEY'];
    } else {
      process.env['AEMET_API_KEY'] = originalAemetApiKey;
    }

    if (originalRetentionDays === undefined) {
      delete process.env['WEATHER_RETENTION_DAYS'];
    } else {
      process.env['WEATHER_RETENTION_DAYS'] = originalRetentionDays;
    }
  });

  it('GET /health responde 200 con status ok y database up', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(httpServer).get('/health').expect(200);
    const body = response.body as HealthBody;

    expect(body.status).toBe('ok');
    expect(body.database).toBe('up');
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it('GET /docs-json publica el contrato OpenAPI con /health, /v1/context y /v1/sources', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(httpServer).get('/docs-json').expect(200);
    const body = response.body as OpenApiDocumentBody;

    expect(body.openapi).toBeDefined();
    expect(body.paths['/health']).toBeDefined();
    expect(body.paths['/v1/context']).toBeDefined();
    expect(body.paths['/v1/sources']).toBeDefined();
  });

  it('GET /v1/sources lista inicialmente las 11 fuentes sembradas con stale=true', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(httpServer).get('/v1/sources').expect(200);
    const body = response.body as SourcesResponse;

    expect(body.sources).toHaveLength(11);
    expect(body.sources.map((item) => item.sourceKey).sort()).toEqual(
      [...ALL_SOURCE_KEYS].sort(),
    );
    for (const source of body.sources) {
      expect(source.stale).toBe(true);
      expect(source.lastSuccessAt).toBeNull();
      expect(source.lastRun).toBeNull();
    }
  });

  it('ejecuta la ingesta real de las 11 fuentes en PostGIS y registra auditoria en ingestion_run', async () => {
    for (const sourceKey of ALL_SOURCE_KEYS) {
      const summary = await orchestrator.runSource(sourceKey, 'manual');
      expect(summary.status).toBe('success');
      expect(summary.recordsWritten).toBeGreaterThan(0);
    }

    const [
      neighbourhoodCount,
      populationCount,
      trafficCount,
      urbanFeatureCount,
      observationCount,
      forecastCount,
      warningCount,
      runCount,
    ] = await Promise.all([
      prisma.neighbourhood.count(),
      prisma.populationStat.count(),
      prisma.trafficRestriction.count(),
      prisma.urbanFeature.count(),
      prisma.weatherObservation.count(),
      prisma.weatherForecast.count(),
      prisma.weatherWarning.count(),
      prisma.ingestionRun.count({ where: { status: 'success' } }),
    ]);

    expect(neighbourhoodCount).toBe(3);
    expect(populationCount).toBe(3);
    expect(trafficCount).toBe(3);
    expect(urbanFeatureCount).toBe(10);
    expect(observationCount).toBe(2);
    expect(forecastCount).toBe(2);
    expect(warningCount).toBe(2);
    expect(runCount).toBe(11);
  });

  it('GET /v1/context agrega todos los bloques espaciales y meteorologicos con atribuciones exactas', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const response = await request(httpServer)
      .get('/v1/context')
      .query({
        lat: QUERY_LAT,
        lon: QUERY_LON,
        at: QUERY_AT,
        radius: QUERY_RADIUS,
      })
      .expect(200);

    const body = response.body as ContextResponse;

    expect(body.query).toEqual({
      lat: QUERY_LAT,
      lon: QUERY_LON,
      at: QUERY_AT,
      radius: QUERY_RADIUS,
    });

    // Barrio (Centro Historico - codigo 58)
    expect(body.neighbourhood).toEqual({
      data: {
        code: '58',
        name: 'CENTRO HISTORICO',
        districtCode: '1',
        districtName: 'CENTRO',
      },
      dataAsOf: '2026-12-01T06:00:00.000Z',
      stale: false,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });

    // Poblacion agregada del padron 2021 para barrio 58
    expect(body.population).toEqual({
      data: {
        neighbourhoodCode: '58',
        year: 2021,
        total: 7,
        men: 3,
        women: 4,
      },
      dataAsOf: '2021-01-01T00:00:00.000Z',
      stale: false,
      attribution: DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    });

    // Meteorologia AEMET (observacion + prediccion horaria + aviso CAP)
    expect(body.weather.stale).toBe(false);
    expect(body.weather.dataAsOf).not.toBeNull();
    expect(body.weather.attribution).toBe(DATA_ATTRIBUTIONS.AEMET);
    expect(body.weather.data.observation).toMatchObject({
      stationId: '6155A',
      observedAt: '2026-12-06T09:00:00.000Z',
      temperatureC: 15.6,
      humidityPct: 65,
      precipitationMm: 0.4,
      pressureHpa: 1019.1,
    });
    expect(body.weather.data.forecast).toMatchObject({
      municipalityCode: '29067',
      validFrom: '2026-12-06T09:00:00.000Z',
      validTo: '2026-12-06T10:00:00.000Z',
      temperatureC: 17,
      humidityPct: 61,
      precipitationMm: 0,
      precipitationProbPct: 45,
      skyStateCode: '14',
      skyStateDescription: 'Nuboso',
    });
    expect(body.weather.data.warnings.length).toBeGreaterThanOrEqual(1);
    expect(body.weather.data.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          capIdentifier: '2.49.0.0.724.0.1.20261206080000.612903',
          areaCode: '612903',
          areaName: 'Sol y Guadalhorce',
          event: 'Lluvias',
          level: 'amarillo',
        }),
      ]),
    );

    // Cortes de trafico activos cercanos con distanceMeters calculada por PostGIS
    expect(body.trafficRestrictions.stale).toBe(false);
    expect(body.trafficRestrictions.dataAsOf).not.toBeNull();
    expect(body.trafficRestrictions.attribution).toBe(
      DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    );
    const matchedTraffic = body.trafficRestrictions.data.find(
      (item) => item.externalId === '80290',
    );
    expect(matchedTraffic).toBeDefined();
    expect(matchedTraffic?.street).toBe('PLAZA DE LA MERCED');
    expect(matchedTraffic?.restrictionType).toBe('Evento');
    expect(matchedTraffic?.distanceMeters).toBeGreaterThan(0);
    expect(matchedTraffic?.distanceMeters).toBeLessThanOrEqual(QUERY_RADIUS);

    // Activos urbanos cercanos (contenedor vidrio + fuente potable) con distanceMeters
    expect(body.urbanFeatures.stale).toBe(false);
    expect(body.urbanFeatures.dataAsOf).not.toBeNull();
    expect(body.urbanFeatures.attribution).toBe(
      DATA_ATTRIBUTIONS.MALAGA_OPEN_DATA,
    );
    const glassContainer = body.urbanFeatures.data.find(
      (item) =>
        item.sourceKey === SOURCE_KEYS.MALAGA_CONTAINERS_GLASS &&
        item.externalId === '10868',
    );
    expect(glassContainer).toBeDefined();
    expect(glassContainer?.featureType).toBe('container_glass');
    expect(glassContainer?.name).toBe('MLG0366');
    expect(glassContainer?.address).toBe('Calle Larios, 4');
    expect(glassContainer?.distanceMeters).toBeGreaterThanOrEqual(0);
    expect(glassContainer?.distanceMeters).toBeLessThan(50);

    const drinkingFountain = body.urbanFeatures.data.find(
      (item) =>
        item.sourceKey === SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS &&
        item.externalId === '401',
    );
    expect(drinkingFountain).toBeDefined();
    expect(drinkingFountain?.distanceMeters).toBeGreaterThan(0);
    expect(drinkingFountain?.distanceMeters).toBeLessThanOrEqual(QUERY_RADIUS);
  });

  it('GET /v1/context devuelve 400 para coordenadas fuera de los poligonos de Malaga', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    await request(httpServer)
      .get('/v1/context')
      .query({ lat: 40.4168, lon: -3.7038 })
      .expect(400);
  });

  it('GET /v1/context devuelve 400 ante parametros de consulta invalidos (lat no numerica o radius fuera de rango)', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];

    await request(httpServer)
      .get('/v1/context')
      .query({ lat: 'abc', lon: -4.42 })
      .expect(400);

    await request(httpServer)
      .get('/v1/context')
      .query({ lat: QUERY_LAT, lon: QUERY_LON, radius: 5000 })
      .expect(400);
  });

  it('degrada de forma controlada ante fallo XML en trafico y HTTP 503 en AEMET preservando los ultimos datos validos como stale=true', async () => {
    stubMode.trafficXmlException = true;
    stubMode.aemetObservation503 = true;

    const trafficFailure = await orchestrator.runSource(
      SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS,
      'manual',
    );
    const observationFailure = await orchestrator.runSource(
      SOURCE_KEYS.AEMET_OBSERVATION,
      'manual',
    );

    expect(trafficFailure.status).toBe('failed');
    expect(trafficFailure.errorMessage).toBeTruthy();
    expect(observationFailure.status).toBe('failed');
    expect(observationFailure.httpStatus).toBe(503);
    expect(observationFailure.errorMessage).toContain('503');

    // Verificar registros de auditoria fallidos en ingestion_run
    const [latestTrafficRun, latestObservationRun] = await Promise.all([
      prisma.ingestionRun.findFirst({
        where: { sourceKey: SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS },
        orderBy: { startedAt: 'desc' },
      }),
      prisma.ingestionRun.findFirst({
        where: { sourceKey: SOURCE_KEYS.AEMET_OBSERVATION },
        orderBy: { startedAt: 'desc' },
      }),
    ]);

    expect(latestTrafficRun?.status).toBe('failed');
    expect(latestTrafficRun?.errorMessage).toBeTruthy();
    expect(latestObservationRun?.status).toBe('failed');
    expect(latestObservationRun?.httpStatus).toBe(503);
    expect(latestObservationRun?.errorMessage).toContain('503');

    // Verificar /v1/sources refleja stale=true y lastError manteniendo lastSuccessAt
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const sourcesResponse = await request(httpServer)
      .get('/v1/sources')
      .expect(200);
    const sourcesBody = sourcesResponse.body as SourcesResponse;

    const trafficSource = sourcesBody.sources.find(
      (item) => item.sourceKey === SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS,
    );
    const observationSource = sourcesBody.sources.find(
      (item) => item.sourceKey === SOURCE_KEYS.AEMET_OBSERVATION,
    );

    expect(trafficSource).toBeDefined();
    expect(trafficSource?.stale).toBe(true);
    expect(trafficSource?.lastStatus).toBe('failed');
    expect(trafficSource?.lastError).toBeTruthy();
    expect(trafficSource?.lastSuccessAt).not.toBeNull();
    expect(trafficSource?.lastRun?.status).toBe('failed');

    expect(observationSource).toBeDefined();
    expect(observationSource?.stale).toBe(true);
    expect(observationSource?.lastStatus).toBe('failed');
    expect(observationSource?.lastError).toContain('503');
    expect(observationSource?.lastSuccessAt).not.toBeNull();
    expect(observationSource?.lastRun?.status).toBe('failed');

    // Verificar que GET /v1/context sigue sirviendo los ultimos datos validos marcados como stale=true
    const contextResponse = await request(httpServer)
      .get('/v1/context')
      .query({
        lat: QUERY_LAT,
        lon: QUERY_LON,
        at: QUERY_AT,
        radius: QUERY_RADIUS,
      })
      .expect(200);
    const contextBody = contextResponse.body as ContextResponse;

    expect(contextBody.trafficRestrictions.stale).toBe(true);
    expect(
      contextBody.trafficRestrictions.data.some(
        (item) => item.externalId === '80290',
      ),
    ).toBe(true);

    expect(contextBody.weather.stale).toBe(true);
    expect(contextBody.weather.data.observation).toMatchObject({
      stationId: '6155A',
      observedAt: '2026-12-06T09:00:00.000Z',
      temperatureC: 15.6,
    });

    // Los bloques no afectados siguen frescos
    expect(contextBody.neighbourhood.stale).toBe(false);
    expect(contextBody.population.stale).toBe(false);
    expect(contextBody.urbanFeatures.stale).toBe(false);
  });

  it('preserva lastDataAsOf en skipped y aplica ciclo de vida CAP Update/Cancel sin borrar historico', async () => {
    const httpServer = app.getHttpServer() as Parameters<typeof request>[0];
    const originalCapId = '2.49.0.0.724.0.1.20261206080000.612903';
    const updatedCapId = '2.49.0.0.724.0.1.20261206091500.612903';
    const cancelCapId = '2.49.0.0.724.0.1.20261206092000.612903.CANCEL';

    try {
      // 1. Re-ejecucion sin cambios -> skipped preservando lastDataAsOf real
      const skippedSummary = await orchestrator.runSource(
        SOURCE_KEYS.AEMET_WARNING,
        'manual',
      );
      expect(skippedSummary.status).toBe('skipped');
      expect(skippedSummary.dataAsOf?.toISOString()).toBe(
        '2026-12-06T07:30:00.000Z',
      );

      const sourceAfterSkip = await prisma.dataSource.findUnique({
        where: { sourceKey: SOURCE_KEYS.AEMET_WARNING },
      });
      expect(sourceAfterSkip?.lastDataAsOf?.toISOString()).toBe(
        '2026-12-06T07:30:00.000Z',
      );

      // 2. CAP Update sustituye el aviso original manteniendo su fila historica
      stubMode.warningContentType = 'application/xml';
      stubMode.warningPayloadOverride = Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>${updatedCapId}</identifier>
          <sender>aemet@aemet.es</sender>
          <sent>2026-12-06T09:15:00+00:00</sent>
          <status>Actual</status>
          <msgType>Update</msgType>
          <references>aemet@aemet.es,${originalCapId},2026-12-06T07:00:00+00:00</references>
          <info>
            <language>es-ES</language>
            <event>Lluvias</event>
            <urgency>Immediate</urgency>
            <severity>Severe</severity>
            <certainty>Observed</certainty>
            <effective>2026-12-06T09:00:00+00:00</effective>
            <onset>2026-12-06T09:00:00+00:00</onset>
            <expires>2026-12-06T20:00:00+00:00</expires>
            <headline>Aviso naranja actualizado por lluvias en Sol y Guadalhorce</headline>
            <parameter>
              <valueName>AEMET-Meteoalerta nivel</valueName>
              <value>naranja</value>
            </parameter>
            <area>
              <areaDesc>Sol y Guadalhorce</areaDesc>
              <polygon>36.70,-4.55 36.70,-4.30 36.80,-4.30 36.80,-4.55 36.70,-4.55</polygon>
              <geocode>
                <valueName>AEMET-Meteoalerta zona</valueName>
                <value>612903</value>
              </geocode>
            </area>
          </info>
        </alert>`,
        'utf8',
      );

      const updateSummary = await orchestrator.runSource(
        SOURCE_KEYS.AEMET_WARNING,
        'manual',
      );
      expect(updateSummary.status).toBe('success');

      const originalRow = await prisma.weatherWarning.findUnique({
        where: {
          capIdentifier_areaCode: {
            capIdentifier: originalCapId,
            areaCode: '612903',
          },
        },
      });
      expect(originalRow).not.toBeNull();
      expect(originalRow?.supersededBy).toBe(updatedCapId);
      expect(originalRow?.supersededAt?.toISOString()).toBe(
        '2026-12-06T09:15:00.000Z',
      );

      // Consulta anterior a la emision del Update (09:10 < sent 09:15, aunque onset/effective sean 09:00)
      const beforeUpdateRes = await request(httpServer)
        .get('/v1/context')
        .query({
          lat: QUERY_LAT,
          lon: QUERY_LON,
          at: '2026-12-06T09:10:00.000Z',
          radius: QUERY_RADIUS,
        })
        .expect(200);
      const beforeUpdateBody = beforeUpdateRes.body as ContextResponse;
      const beforeUpdateIds = beforeUpdateBody.weather.data.warnings.map(
        (warning) => warning.capIdentifier,
      );
      expect(beforeUpdateIds).toContain(originalCapId);
      expect(beforeUpdateIds).not.toContain(updatedCapId);

      // Consulta en/despues del Update (09:15 y 09:30)
      for (const atAfterUpdate of ['2026-12-06T09:15:00.000Z', QUERY_AT]) {
        const afterUpdateRes = await request(httpServer)
          .get('/v1/context')
          .query({
            lat: QUERY_LAT,
            lon: QUERY_LON,
            at: atAfterUpdate,
            radius: QUERY_RADIUS,
          })
          .expect(200);
        const afterUpdateBody = afterUpdateRes.body as ContextResponse;
        const updateIds = afterUpdateBody.weather.data.warnings.map(
          (warning) => warning.capIdentifier,
        );
        expect(updateIds).toContain(updatedCapId);
        expect(updateIds).not.toContain(originalCapId);
      }

      // 3. CAP Cancel sin <info> cancela la version actualizada sin borrar historico
      stubMode.warningPayloadOverride = Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>${cancelCapId}</identifier>
          <sender>aemet@aemet.es</sender>
          <sent>2026-12-06T09:20:00+00:00</sent>
          <status>Actual</status>
          <msgType>Cancel</msgType>
          <references>aemet@aemet.es,${updatedCapId},2026-12-06T09:15:00+00:00</references>
        </alert>`,
        'utf8',
      );

      const cancelSummary = await orchestrator.runSource(
        SOURCE_KEYS.AEMET_WARNING,
        'manual',
      );
      expect(cancelSummary.status).toBe('success');

      const updatedRow = await prisma.weatherWarning.findUnique({
        where: {
          capIdentifier_areaCode: {
            capIdentifier: updatedCapId,
            areaCode: '612903',
          },
        },
      });
      expect(updatedRow).not.toBeNull();
      expect(updatedRow?.supersededBy).toBe(cancelCapId);
      expect(updatedRow?.supersededAt?.toISOString()).toBe(
        '2026-12-06T09:20:00.000Z',
      );

      // Tras el Cancel, las consultas historicas anteriores siguen devolviendo la version vigente en cada instante
      const historicBeforeUpdateRes = await request(httpServer)
        .get('/v1/context')
        .query({
          lat: QUERY_LAT,
          lon: QUERY_LON,
          at: '2026-12-06T09:10:00.000Z',
          radius: QUERY_RADIUS,
        })
        .expect(200);
      const historicBeforeUpdateIds = (
        historicBeforeUpdateRes.body as ContextResponse
      ).weather.data.warnings.map((warning) => warning.capIdentifier);
      expect(historicBeforeUpdateIds).toContain(originalCapId);
      expect(historicBeforeUpdateIds).not.toContain(updatedCapId);
      expect(historicBeforeUpdateIds).not.toContain(cancelCapId);

      const historicBetweenUpdateAndCancelRes = await request(httpServer)
        .get('/v1/context')
        .query({
          lat: QUERY_LAT,
          lon: QUERY_LON,
          at: '2026-12-06T09:17:00.000Z',
          radius: QUERY_RADIUS,
        })
        .expect(200);
      const historicBetweenIds = (
        historicBetweenUpdateAndCancelRes.body as ContextResponse
      ).weather.data.warnings.map((warning) => warning.capIdentifier);
      expect(historicBetweenIds).toContain(updatedCapId);
      expect(historicBetweenIds).not.toContain(originalCapId);
      expect(historicBetweenIds).not.toContain(cancelCapId);

      // En y despues del instante de cancelacion (09:20 y 09:30), ninguna version permanece activa
      for (const atAfterCancel of ['2026-12-06T09:20:00.000Z', QUERY_AT]) {
        const afterCancelRes = await request(httpServer)
          .get('/v1/context')
          .query({
            lat: QUERY_LAT,
            lon: QUERY_LON,
            at: atAfterCancel,
            radius: QUERY_RADIUS,
          })
          .expect(200);
        const afterCancelBody = afterCancelRes.body as ContextResponse;
        const cancelIds = afterCancelBody.weather.data.warnings.map(
          (warning) => warning.capIdentifier,
        );
        expect(cancelIds).not.toContain(updatedCapId);
        expect(cancelIds).not.toContain(originalCapId);
        expect(cancelIds).not.toContain(cancelCapId);
      }
    } finally {
      stubMode.warningPayloadOverride = null;
      stubMode.warningContentType = 'application/gzip';
    }
  });
});
