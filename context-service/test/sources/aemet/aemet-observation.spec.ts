import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SOURCE_URLS,
  SOURCE_KEYS,
  computeSha256,
  type HttpFetcher,
  type HttpFetchOptions,
  type HttpFetchResult,
} from '../../../src/contracts/index.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import {
  AemetClientService,
  AemetObservationHandler,
  decodeAemetBuffer,
  metersPerSecondToKmh,
  parseAemetObservations,
} from '../../../src/sources/aemet/index.js';

function createMockConfig(
  values: Readonly<Record<string, string | number | undefined>>,
): ConfigService {
  return {
    get: <T>(key: string): T | undefined => values[key] as T | undefined,
  } as unknown as ConfigService;
}

interface ObservationTxMock {
  readonly weatherObservation: {
    readonly upsert: ReturnType<typeof vi.fn>;
    readonly deleteMany: ReturnType<typeof vi.fn>;
  };
}

function createMockPrisma(): {
  readonly prisma: PrismaService;
  readonly tx: ObservationTxMock;
  readonly transactionSpy: ReturnType<typeof vi.fn>;
} {
  const tx: ObservationTxMock = {
    weatherObservation: {
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const transactionSpy = vi.fn(
    async <T>(fn: (client: ObservationTxMock) => Promise<T>): Promise<T> =>
      fn(tx),
  );
  const prisma = {
    $transaction: transactionSpy,
  } as unknown as PrismaService;
  return { prisma, tx, transactionSpy };
}

describe('AemetObservationNormalizer y AemetObservationHandler', () => {
  const fixtureBuffer = readFileSync(
    resolve('test/fixtures/aemet/observation-6155A.iso8859-15.json'),
  );

  describe('parseAemetObservations', () => {
    it('normaliza observaciones ISO-8859-15 y convierte viento vv/vmax de m/s a km/h', () => {
      const text = decodeAemetBuffer(fixtureBuffer, null);
      const records = parseAemetObservations(text);

      expect(records).toHaveLength(2);
      expect(records[0]).toMatchObject({
        stationId: '6155A',
        stationName: 'MÁLAGA AEROPUERTO',
        observedAt: new Date('2026-12-06T08:00:00.000Z'),
        temperatureC: 14.2,
        minTemperatureC: 13.5,
        maxTemperatureC: 14.8,
        humidityPct: 71,
        precipitationMm: 0,
        windSpeedKmh: 12.6,
        windGustKmh: 18.7,
        windDirectionDeg: 140,
        pressureHpa: 1018.4,
      });

      expect(records[1]).toMatchObject({
        stationId: '6155A',
        stationName: 'Málaga - Estación Aeropuerto',
        observedAt: new Date('2026-12-06T09:00:00.000Z'),
        temperatureC: 15.6,
        precipitationMm: 0.4,
        windSpeedKmh: 14.8,
        windGustKmh: 24.5,
      });
    });

    it('convierte correctamente m/s a km/h redondeado a 1 decimal', () => {
      expect(metersPerSecondToKmh(3.5)).toBe(12.6);
      expect(metersPerSecondToKmh(5.2)).toBe(18.7);
      expect(metersPerSecondToKmh(null)).toBeNull();
    });

    it('deduplica filas con misma estacion y observedAt y descarta fechas invalidas', () => {
      const json = JSON.stringify([
        { idema: '6155A', fint: 'fecha-invalida', ta: 10 },
        { idema: '6155A', fint: '2026-12-06T09:00:00', ta: 15.0 },
        { idema: '6155A', fint: '2026-12-06T09:00:00Z', ta: 15.5 },
      ]);
      const records = parseAemetObservations(json);
      expect(records).toHaveLength(1);
      expect(records[0].observedAt.toISOString()).toBe(
        '2026-12-06T09:00:00.000Z',
      );
      expect(records[0].temperatureC).toBe(15.5);
    });
  });

  describe('AemetObservationHandler.ingest', () => {
    it('ejecuta upsert idempotente por (stationId, observedAt) y purga filas anteriores a la retencion', async () => {
      const config = createMockConfig({
        AEMET_API_KEY: 'clave-prueba',
        WEATHER_RETENTION_DAYS: '30',
      });
      const client = new AemetClientService(config);
      const { prisma, tx, transactionSpy } = createMockPrisma();
      const handler = new AemetObservationHandler(client, prisma, config);

      const now = new Date('2026-12-06T10:00:00.000Z');
      const expectedCutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce({
          buffer: Buffer.from(
            JSON.stringify({
              estado: 200,
              descripcion: 'exito',
              datos: 'https://opendata.aemet.es/opendata/sh/obs-6155A',
            }),
            'utf8',
          ),
          status: 200,
          contentType: 'application/json',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_OBSERVATION],
        })
        .mockResolvedValueOnce({
          buffer: fixtureBuffer,
          status: 200,
          contentType: 'text/plain; charset=ISO-8859-15',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: 'https://opendata.aemet.es/opendata/sh/obs-6155A',
        });

      const result = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_OBSERVATION],
        lastContentHash: null,
        now,
        http: { fetchBuffer } satisfies HttpFetcher,
      });

      expect(handler.sourceKey).toBe(SOURCE_KEYS.AEMET_OBSERVATION);
      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(tx.weatherObservation.upsert).toHaveBeenCalledTimes(2);
      expect(tx.weatherObservation.upsert).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            stationId_observedAt: {
              stationId: '6155A',
              observedAt: new Date('2026-12-06T08:00:00.000Z'),
            },
          },
        }),
      );
      expect(tx.weatherObservation.deleteMany).toHaveBeenCalledWith({
        where: {
          observedAt: {
            lt: expectedCutoff,
          },
        },
      });

      expect(result).toEqual({
        status: 'success',
        httpStatus: 200,
        attempts: 2,
        contentHash: computeSha256(fixtureBuffer),
        recordsRead: 2,
        recordsWritten: 2,
        dataAsOf: new Date('2026-12-06T09:00:00.000Z'),
      });
    });

    it('omite la escritura devolviendo skipped preservando la fecha real de observacion y nunca ctx.now', async () => {
      const config = createMockConfig({ AEMET_API_KEY: 'clave-prueba' });
      const client = new AemetClientService(config);
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new AemetObservationHandler(client, prisma, config);

      const buildFetchBuffer = () =>
        vi
          .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
          .mockResolvedValueOnce({
            buffer: Buffer.from(
              JSON.stringify({
                estado: 200,
                descripcion: 'exito',
                datos: 'https://opendata.aemet.es/opendata/sh/obs-6155A',
              }),
              'utf8',
            ),
            status: 200,
            contentType: 'application/json',
            attempts: 1,
            lastModified: null,
            etag: null,
            finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_OBSERVATION],
          })
          .mockResolvedValueOnce({
            buffer: fixtureBuffer,
            status: 200,
            contentType: 'text/plain; charset=ISO-8859-15',
            attempts: 1,
            lastModified: null,
            etag: null,
            finalUrl: 'https://opendata.aemet.es/opendata/sh/obs-6155A',
          });

      const now = new Date('2026-12-06T12:00:00.000Z');
      const previousDataAsOf = new Date('2026-12-06T09:00:00.000Z');

      const withPrevious = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_OBSERVATION],
        lastContentHash: computeSha256(fixtureBuffer),
        lastDataAsOf: previousDataAsOf,
        now,
        http: { fetchBuffer: buildFetchBuffer() } satisfies HttpFetcher,
      });

      expect(withPrevious.status).toBe('skipped');
      expect(withPrevious.recordsWritten).toBe(0);
      expect(withPrevious.dataAsOf).toEqual(previousDataAsOf);
      expect(withPrevious.dataAsOf).not.toEqual(now);

      const withoutPrevious = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_OBSERVATION,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_OBSERVATION],
        lastContentHash: computeSha256(fixtureBuffer),
        lastDataAsOf: null,
        now,
        http: { fetchBuffer: buildFetchBuffer() } satisfies HttpFetcher,
      });

      expect(withoutPrevious.status).toBe('skipped');
      expect(withoutPrevious.dataAsOf).toEqual(
        new Date('2026-12-06T09:00:00.000Z'),
      );
      expect(withoutPrevious.dataAsOf).not.toEqual(now);
      expect(transactionSpy).not.toHaveBeenCalled();
    });
  });
});
