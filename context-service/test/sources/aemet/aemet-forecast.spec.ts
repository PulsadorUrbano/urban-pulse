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
  AemetForecastHandler,
  parseAemetForecasts,
} from '../../../src/sources/aemet/index.js';

function createMockConfig(
  values: Readonly<Record<string, string | number | undefined>>,
): ConfigService {
  return {
    get: <T>(key: string): T | undefined => values[key] as T | undefined,
  } as unknown as ConfigService;
}

interface ForecastTxMock {
  readonly weatherForecast: {
    readonly upsert: ReturnType<typeof vi.fn>;
    readonly deleteMany: ReturnType<typeof vi.fn>;
  };
}

function createMockPrisma(): {
  readonly prisma: PrismaService;
  readonly tx: ForecastTxMock;
  readonly transactionSpy: ReturnType<typeof vi.fn>;
} {
  const tx: ForecastTxMock = {
    weatherForecast: {
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
    },
  };
  const transactionSpy = vi.fn(
    async <T>(fn: (client: ForecastTxMock) => Promise<T>): Promise<T> => fn(tx),
  );
  const prisma = {
    $transaction: transactionSpy,
  } as unknown as PrismaService;
  return { prisma, tx, transactionSpy };
}

describe('AemetForecastNormalizer y AemetForecastHandler', () => {
  const fixtureBuffer = readFileSync(
    resolve('test/fixtures/aemet/forecast-29067.json'),
  );

  describe('parseAemetForecasts', () => {
    it('convierte elaborado y franjas horarias CET (+01:00) a UTC con validTo = validFrom + 1h', () => {
      const slots = parseAemetForecasts(fixtureBuffer.toString('utf8'));

      expect(slots).toHaveLength(2);
      expect(slots[0]).toMatchObject({
        municipalityCode: '29067',
        municipalityName: 'Málaga',
        issuedAt: new Date('2026-12-06T07:15:00.000Z'),
        validFrom: new Date('2026-12-06T08:00:00.000Z'),
        validTo: new Date('2026-12-06T09:00:00.000Z'),
        temperatureC: 15,
        feelsLikeC: 14,
        humidityPct: 68,
        precipitationMm: 0,
        precipitationProbPct: 15,
        windSpeedKmh: 14,
        windDirection: 'SE',
        skyStateCode: '12',
        skyStateDescription: 'Poco nuboso',
      });

      // Hora 10: precipitacion "Ip" -> 0 mm, probPrecipitacion horaria 45 sobre el rango 0814
      expect(slots[1]).toMatchObject({
        municipalityCode: '29067',
        issuedAt: new Date('2026-12-06T07:15:00.000Z'),
        validFrom: new Date('2026-12-06T09:00:00.000Z'),
        validTo: new Date('2026-12-06T10:00:00.000Z'),
        temperatureC: 17,
        feelsLikeC: 17,
        humidityPct: 61,
        precipitationMm: 0,
        precipitationProbPct: 45,
        windSpeedKmh: 18,
        windDirection: 'E',
        skyStateCode: '14',
        skyStateDescription: 'Nuboso',
      });
    });

    it('convierte correctamente franjas horarias en horario de verano CEST (+02:00) a UTC', () => {
      const summerJson = JSON.stringify([
        {
          id: 29067,
          nombre: 'Málaga',
          elaborado: '2026-07-15T12:30:00',
          prediccion: {
            dia: [
              {
                fecha: '2026-07-15T00:00:00',
                temperatura: [{ value: '31', periodo: '16' }],
                sensTermica: [{ value: '33', periodo: '16' }],
                humedadRelativa: [{ value: '45', periodo: '16' }],
                precipitacion: [{ value: '0', periodo: '16' }],
                probPrecipitacion: [{ value: '5', periodo: '1420' }],
                vientoAndRachaMax: [
                  { direccion: ['S'], velocidad: ['12'], periodo: '16' },
                ],
                estadoCielo: [
                  { value: '11', periodo: '16', descripcion: 'Despejado' },
                ],
              },
            ],
          },
        },
      ]);

      const slots = parseAemetForecasts(summerJson);
      expect(slots).toHaveLength(1);
      expect(slots[0].issuedAt.toISOString()).toBe('2026-07-15T10:30:00.000Z');
      expect(slots[0].validFrom.toISOString()).toBe('2026-07-15T14:00:00.000Z');
      expect(slots[0].validTo.toISOString()).toBe('2026-07-15T15:00:00.000Z');
      expect(slots[0].precipitationProbPct).toBe(5);
    });
  });

  describe('AemetForecastHandler.ingest', () => {
    it('ejecuta upsert idempotente por (municipalityCode, issuedAt, validFrom) y purga filas con validTo < cutoff', async () => {
      const config = createMockConfig({
        AEMET_API_KEY: 'clave-prueba',
        WEATHER_RETENTION_DAYS: '90',
      });
      const client = new AemetClientService(config);
      const { prisma, tx, transactionSpy } = createMockPrisma();
      const handler = new AemetForecastHandler(client, prisma, config);

      const now = new Date('2026-12-06T08:30:00.000Z');
      const expectedCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce({
          buffer: Buffer.from(
            JSON.stringify({
              estado: 200,
              descripcion: 'exito',
              datos: 'https://opendata.aemet.es/opendata/sh/pred-29067',
            }),
            'utf8',
          ),
          status: 200,
          contentType: 'application/json',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_FORECAST],
        })
        .mockResolvedValueOnce({
          buffer: fixtureBuffer,
          status: 200,
          contentType: 'application/json; charset=UTF-8',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: 'https://opendata.aemet.es/opendata/sh/pred-29067',
        });

      const result = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_FORECAST,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_FORECAST],
        lastContentHash: null,
        now,
        http: { fetchBuffer } satisfies HttpFetcher,
      });

      expect(handler.sourceKey).toBe(SOURCE_KEYS.AEMET_FORECAST);
      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(tx.weatherForecast.upsert).toHaveBeenCalledTimes(2);
      expect(tx.weatherForecast.upsert).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          where: {
            municipalityCode_issuedAt_validFrom: {
              municipalityCode: '29067',
              issuedAt: new Date('2026-12-06T07:15:00.000Z'),
              validFrom: new Date('2026-12-06T08:00:00.000Z'),
            },
          },
        }),
      );
      expect(tx.weatherForecast.deleteMany).toHaveBeenCalledWith({
        where: {
          validTo: {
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
        dataAsOf: new Date('2026-12-06T07:15:00.000Z'),
      });
    });

    it('omite la escritura en skipped preservando la fecha de elaboracion real sin usar ctx.now', async () => {
      const config = createMockConfig({ AEMET_API_KEY: 'clave-prueba' });
      const client = new AemetClientService(config);
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new AemetForecastHandler(client, prisma, config);

      const buildFetchBuffer = () =>
        vi
          .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
          .mockResolvedValueOnce({
            buffer: Buffer.from(
              JSON.stringify({
                estado: 200,
                descripcion: 'exito',
                datos: 'https://opendata.aemet.es/opendata/sh/pred-29067',
              }),
              'utf8',
            ),
            status: 200,
            contentType: 'application/json',
            attempts: 1,
            lastModified: null,
            etag: null,
            finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_FORECAST],
          })
          .mockResolvedValueOnce({
            buffer: fixtureBuffer,
            status: 200,
            contentType: 'application/json; charset=UTF-8',
            attempts: 1,
            lastModified: null,
            etag: null,
            finalUrl: 'https://opendata.aemet.es/opendata/sh/pred-29067',
          });

      const now = new Date('2026-12-06T12:00:00.000Z');
      const previousDataAsOf = new Date('2026-12-06T07:15:00.000Z');

      const withPrevious = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_FORECAST,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_FORECAST],
        lastContentHash: computeSha256(fixtureBuffer),
        lastDataAsOf: previousDataAsOf,
        now,
        http: { fetchBuffer: buildFetchBuffer() } satisfies HttpFetcher,
      });

      expect(withPrevious.status).toBe('skipped');
      expect(withPrevious.dataAsOf).toEqual(previousDataAsOf);
      expect(withPrevious.dataAsOf).not.toEqual(now);

      const withoutPrevious = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_FORECAST,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_FORECAST],
        lastContentHash: computeSha256(fixtureBuffer),
        lastDataAsOf: null,
        now,
        http: { fetchBuffer: buildFetchBuffer() } satisfies HttpFetcher,
      });

      expect(withoutPrevious.status).toBe('skipped');
      expect(withoutPrevious.dataAsOf).toEqual(
        new Date('2026-12-06T07:15:00.000Z'),
      );
      expect(withoutPrevious.dataAsOf).not.toEqual(now);
      expect(transactionSpy).not.toHaveBeenCalled();
    });
  });
});
