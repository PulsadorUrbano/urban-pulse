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
  AemetApiError,
  AemetClientService,
  AemetWarningHandler,
  extractTarGzFiles,
  parseAemetWarningsFromBuffer,
  parseCapPolygonsToMultiPolygon,
} from '../../../src/sources/aemet/index.js';

function createMockConfig(
  values: Readonly<Record<string, string | number | undefined>>,
): ConfigService {
  return {
    get: <T>(key: string): T | undefined => values[key] as T | undefined,
  } as unknown as ConfigService;
}

interface WarningTxMock {
  readonly $executeRaw: ReturnType<typeof vi.fn>;
  readonly weatherWarning: {
    readonly deleteMany: ReturnType<typeof vi.fn>;
  };
}

function createMockPrisma(): {
  readonly prisma: PrismaService;
  readonly tx: WarningTxMock;
  readonly transactionSpy: ReturnType<typeof vi.fn>;
} {
  const tx: WarningTxMock = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    weatherWarning: {
      deleteMany: vi.fn().mockResolvedValue({ count: 3 }),
    },
  };
  const transactionSpy = vi.fn(
    async <T>(fn: (client: WarningTxMock) => Promise<T>): Promise<T> => fn(tx),
  );
  const prisma = {
    $transaction: transactionSpy,
  } as unknown as PrismaService;
  return { prisma, tx, transactionSpy };
}

describe('AemetTarUtils, AemetWarningNormalizer y AemetWarningHandler', () => {
  const tarGzBuffer = readFileSync(
    resolve('test/fixtures/aemet/warnings-area-61.tar.gz'),
  );
  const plainXmlBuffer = readFileSync(
    resolve('test/fixtures/aemet/warning-malaga-cap.xml'),
  );

  describe('extractTarGzFiles', () => {
    it('extrae los ficheros XML regulares del .tar.gz omitiendo directorios', () => {
      const files = extractTarGzFiles(tarGzBuffer);
      const names = files.map((file) => file.name);

      expect(files).toHaveLength(3);
      expect(names).toEqual([
        'area61/Z_CAP_C_LEMM_20261206080000_612903.xml',
        'area61/Z_CAP_C_LEMM_20261206083000_612904.xml',
        'area61/Z_CAP_C_LEMM_20261206080000_614101.xml',
      ]);
    });
  });

  describe('parseCapPolygonsToMultiPolygon', () => {
    it('convierte pares CAP lat,lon a GeoJSON MultiPolygon 2D [lon, lat] cerrando el anillo', () => {
      const geom = parseCapPolygonsToMultiPolygon(
        '36.70,-4.55 36.70,-4.30 36.80,-4.30 36.80,-4.55',
      );

      expect(geom).toEqual({
        type: 'MultiPolygon',
        coordinates: [
          [
            [
              [-4.55, 36.7],
              [-4.3, 36.7],
              [-4.3, 36.8],
              [-4.55, 36.8],
              [-4.55, 36.7],
            ],
          ],
        ],
      });
    });
  });

  describe('parseAemetWarningsFromBuffer', () => {
    it('extrae el .tar.gz, filtra a espanol y zonas de Malaga (6129xx), descartando Sevilla (614101)', () => {
      const warnings = parseAemetWarningsFromBuffer(
        tarGzBuffer,
        'application/gzip',
      );

      expect(warnings).toHaveLength(2);

      // 1) Sol y Guadalhorce (612903) con poligono y parametro nivel = amarillo
      expect(warnings[0]).toMatchObject({
        capIdentifier: '2.49.0.0.724.0.1.20261206080000.612903',
        areaCode: '612903',
        areaName: 'Sol y Guadalhorce',
        event: 'Lluvias',
        severity: 'Moderate',
        urgency: 'Expected',
        certainty: 'Likely',
        level: 'amarillo',
        headline: 'Aviso amarillo por lluvias en Sol y Guadalhorce',
        sentAt: new Date('2026-12-06T07:00:00.000Z'),
        effectiveAt: new Date('2026-12-06T08:00:00.000Z'),
        onsetAt: new Date('2026-12-06T09:00:00.000Z'),
        expiresAt: new Date('2026-12-06T19:00:00.000Z'),
      });
      expect(warnings[0].geom?.type).toBe('MultiPolygon');
      expect(warnings[0].geom?.coordinates[0][0][0]).toEqual([-4.55, 36.7]);

      // 2) Axarquia (612904) en ISO-8859-15 sin poligono, nivel derivado de severity=Severe -> naranja
      expect(warnings[1]).toMatchObject({
        capIdentifier: '2.49.0.0.724.0.1.20261206083000.612904',
        areaCode: '612904',
        areaName: 'Axarquía',
        event: 'Fenómenos Costeros',
        severity: 'Severe',
        level: 'naranja',
        headline: 'Aviso naranja por oleaje en la Axarquía',
        geom: null,
      });
    });

    it('soporta tambien un XML CAP 1.2 plano sin compresion .tar.gz', () => {
      const warnings = parseAemetWarningsFromBuffer(
        plainXmlBuffer,
        'application/xml',
      );
      expect(warnings).toHaveLength(1);
      expect(warnings[0].areaCode).toBe('612903');
    });
  });

  describe('AemetWarningHandler.ingest', () => {
    it('inserta avisos mediante $executeRaw con geometria PostGIS y purga avisos expirados', async () => {
      const config = createMockConfig({
        AEMET_API_KEY: 'clave-prueba',
        WEATHER_RETENTION_DAYS: '60',
      });
      const client = new AemetClientService(config);
      const { prisma, tx, transactionSpy } = createMockPrisma();
      const handler = new AemetWarningHandler(client, prisma, config);

      const now = new Date('2026-12-06T10:00:00.000Z');
      const expectedCutoff = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce({
          buffer: Buffer.from(
            JSON.stringify({
              estado: 200,
              descripcion: 'exito',
              datos: 'https://opendata.aemet.es/opendata/sh/avisos-area-61',
            }),
            'utf8',
          ),
          status: 200,
          contentType: 'application/json',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        })
        .mockResolvedValueOnce({
          buffer: tarGzBuffer,
          status: 200,
          contentType: 'application/gzip',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: 'https://opendata.aemet.es/opendata/sh/avisos-area-61',
        });

      const result = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        lastContentHash: null,
        now,
        http: { fetchBuffer } satisfies HttpFetcher,
      });

      expect(handler.sourceKey).toBe(SOURCE_KEYS.AEMET_WARNING);
      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
      expect(tx.weatherWarning.deleteMany).toHaveBeenCalledWith({
        where: {
          expiresAt: {
            lt: expectedCutoff,
          },
        },
      });

      expect(result).toEqual({
        status: 'success',
        httpStatus: 200,
        attempts: 2,
        contentHash: computeSha256(tarGzBuffer),
        recordsRead: 2,
        recordsWritten: 2,
        dataAsOf: new Date('2026-12-06T07:30:00.000Z'),
      });
    });

    it('trata estado 404 de AEMET como ausencia de avisos activos y ejecuta igualmente la purga de retencion', async () => {
      const config = createMockConfig({
        AEMET_API_KEY: 'clave-prueba',
        WEATHER_RETENTION_DAYS: '90',
      });
      const client = new AemetClientService(config);
      const { prisma, tx, transactionSpy } = createMockPrisma();
      const handler = new AemetWarningHandler(client, prisma, config);

      const now = new Date('2026-12-06T11:00:00.000Z');
      const expectedCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce({
          buffer: Buffer.from(
            JSON.stringify({
              estado: 404,
              descripcion: 'No hay avisos activos para el area 61',
            }),
            'utf8',
          ),
          status: 200,
          contentType: 'application/json',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        });

      const result = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        lastContentHash: null,
        now,
        http: { fetchBuffer } satisfies HttpFetcher,
      });

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(tx.$executeRaw).not.toHaveBeenCalled();
      expect(tx.weatherWarning.deleteMany).toHaveBeenCalledWith({
        where: {
          expiresAt: {
            lt: expectedCutoff,
          },
        },
      });
      expect(result).toEqual({
        status: 'success',
        httpStatus: 404,
        attempts: 1,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf: now,
      });
    });

    it('propaga errores AEMET distintos de 404 (por ejemplo 401)', async () => {
      const config = createMockConfig({ AEMET_API_KEY: 'clave-invalida' });
      const client = new AemetClientService(config);
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new AemetWarningHandler(client, prisma, config);

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce({
          buffer: Buffer.from(
            JSON.stringify({
              estado: 401,
              descripcion: 'API key invalido',
            }),
            'utf8',
          ),
          status: 200,
          contentType: 'application/json',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        });

      await expect(
        handler.ingest({
          sourceKey: SOURCE_KEYS.AEMET_WARNING,
          datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
          lastContentHash: null,
          now: new Date('2026-12-06T11:00:00.000Z'),
          http: { fetchBuffer } satisfies HttpFetcher,
        }),
      ).rejects.toBeInstanceOf(AemetApiError);

      expect(transactionSpy).not.toHaveBeenCalled();
    });
  });
});
