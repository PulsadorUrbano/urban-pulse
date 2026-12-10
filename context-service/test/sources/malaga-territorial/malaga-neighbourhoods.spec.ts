import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SOURCE_URLS,
  SOURCE_KEYS,
  computeSha256,
  type HttpFetchResult,
  type HttpFetcher,
  type SourceRunContext,
} from '../../../src/contracts/index.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import {
  MalagaNeighbourhoodsHandler,
  normalizeMalagaNeighbourhoodsGeoJson,
} from '../../../src/sources/malaga-territorial/index.js';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = resolve(
  CURRENT_DIR,
  '../../fixtures/malaga-territorial',
);

function loadFixture(fileName: string): Buffer {
  return readFileSync(resolve(FIXTURES_DIR, fileName));
}

function createFetchResult(
  buffer: Buffer,
  overrides: Partial<HttpFetchResult> = {},
): HttpFetchResult {
  return {
    buffer,
    status: 200,
    contentType: 'application/geo+json',
    attempts: 1,
    lastModified: null,
    etag: null,
    finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_NEIGHBOURHOODS],
    ...overrides,
  };
}

interface RawQueryCapture {
  readonly sql: string;
  readonly values: readonly unknown[];
}

function createMockPrisma(): {
  prisma: PrismaService;
  transactionSpy: ReturnType<typeof vi.fn>;
  executedQueries: RawQueryCapture[];
} {
  const executedQueries: RawQueryCapture[] = [];

  const tx = {
    $executeRaw: vi.fn(
      async (strings: TemplateStringsArray, ...values: unknown[]) => {
        executedQueries.push({
          sql: strings.join('?'),
          values,
        });
        return 1;
      },
    ),
  };

  const transactionSpy = vi.fn(
    async (callback: (client: typeof tx) => Promise<void>) => {
      await callback(tx);
    },
  );

  const prisma = {
    $transaction: transactionSpy,
  } as unknown as PrismaService;

  return { prisma, transactionSpy, executedQueries };
}

function createRunContext(
  fetchResult: HttpFetchResult,
  overrides: Partial<SourceRunContext> = {},
): SourceRunContext {
  const http: HttpFetcher = {
    fetchBuffer: vi.fn(async () => fetchResult),
  };

  return {
    sourceKey: SOURCE_KEYS.MALAGA_NEIGHBOURHOODS,
    datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_NEIGHBOURHOODS],
    lastContentHash: null,
    now: new Date('2026-12-06T10:00:00.000Z'),
    http,
    ...overrides,
  };
}

describe('Cartografia de barrios de Malaga (normalizador y handler)', () => {
  describe('normalizeMalagaNeighbourhoodsGeoJson', () => {
    const now = new Date('2026-12-06T10:00:00.000Z');

    it('recorta espacios, convierte Polygon 3D a MultiPolygon 2D y fusiona NUMBARRIO duplicados', () => {
      const buffer = loadFixture('barrios-sample.geojson');

      const result = normalizeMalagaNeighbourhoodsGeoJson(buffer, { now });

      expect(result.recordsRead).toBe(4);
      expect(result.items).toHaveLength(3);
      expect(result.dataAsOf.toISOString()).toBe('2026-12-01T06:00:00.000Z');

      const canada = result.items.find((item) => item.code === '307');
      expect(canada).toBeDefined();
      expect(canada?.name).toBe('CAÑADA DE CEUTA');
      expect(canada?.districtCode).toBe('8');
      expect(canada?.districtName).toBe('CHURRIANA');
      expect(canada?.geometry.type).toBe('MultiPolygon');
      expect(canada?.geometry.coordinates).toHaveLength(1);
      expect(canada?.geometry.coordinates[0]?.[0]?.[0]).toEqual([
        -4.51447866, 36.65539812,
      ]);

      const centro = result.items.find((item) => item.code === '58');
      expect(centro).toBeDefined();
      expect(centro?.name).toBe('CENTRO HISTORICO');
      expect(centro?.districtCode).toBe('1');
      expect(centro?.districtName).toBe('CENTRO');
      expect(centro?.geometry.type).toBe('MultiPolygon');
      expect(centro?.geometry.coordinates).toHaveLength(2);

      const teatinos = result.items.find((item) => item.code === '517');
      expect(teatinos).toBeDefined();
      expect(teatinos?.name).toBe('TEATINOS - UNIVERSIDAD');
      expect(teatinos?.districtCode).toBeNull();
      expect(teatinos?.districtName).toBeNull();
      expect(teatinos?.geometry.coordinates[0]?.[0]?.[0]).toEqual([
        -4.4785, 36.7145,
      ]);
    });

    it('prioriza lastModified sobre timeStamp del GeoJSON y usa now como respaldo', () => {
      const buffer = loadFixture('barrios-sample.geojson');
      const lastModified = new Date('2026-12-05T14:30:00.000Z');

      const withHeader = normalizeMalagaNeighbourhoodsGeoJson(buffer, {
        lastModified,
        now,
      });
      expect(withHeader.dataAsOf.toISOString()).toBe(
        '2026-12-05T14:30:00.000Z',
      );

      const withoutTimestamp = Buffer.from(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-4.42, 36.72],
                    [-4.41, 36.72],
                    [-4.41, 36.73],
                    [-4.42, 36.72],
                  ],
                ],
              },
              properties: {
                ID_BARRIO: 999,
                NOMCOMUNBAR: 'BARRIO RESPALDO   ',
              },
            },
          ],
        }),
        'utf8',
      );

      const fallbackResult = normalizeMalagaNeighbourhoodsGeoJson(
        withoutTimestamp,
        { now },
      );
      expect(fallbackResult.dataAsOf).toBe(now);
      expect(fallbackResult.items[0]?.code).toBe('999');
      expect(fallbackResult.items[0]?.name).toBe('BARRIO RESPALDO');
    });

    it('rechaza ServiceExceptionReport XML, GeoJSON truncado y payloads no FeatureCollection o vacios', () => {
      expect(() =>
        normalizeMalagaNeighbourhoodsGeoJson(
          loadFixture('service-exception.xml'),
          { now },
        ),
      ).toThrow(/ServiceExceptionReport/i);

      expect(() =>
        normalizeMalagaNeighbourhoodsGeoJson(
          loadFixture('barrios-truncated.geojson'),
          { now },
        ),
      ).toThrow(/corrupto o truncado/i);

      expect(() =>
        normalizeMalagaNeighbourhoodsGeoJson(
          Buffer.from('{"type":"Feature","properties":{}}', 'utf8'),
          { now },
        ),
      ).toThrow(/FeatureCollection/i);

      expect(() =>
        normalizeMalagaNeighbourhoodsGeoJson(
          Buffer.from(
            JSON.stringify({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [-4.42, 36.72] },
                  properties: { NUMBARRIO: 1, NOMBARRIO: 'PUNTO INVALIDO' },
                },
              ],
            }),
            'utf8',
          ),
          { now },
        ),
      ).toThrow(/No se encontraron barrios validos/i);
    });
  });

  describe('MalagaNeighbourhoodsHandler', () => {
    it('persiste barrios normalizados dentro de una transaccion usando PostGIS parametrizado', async () => {
      const buffer = loadFixture('barrios-sample.geojson');
      const { prisma, transactionSpy, executedQueries } = createMockPrisma();
      const handler = new MalagaNeighbourhoodsHandler(prisma);
      const ctx = createRunContext(createFetchResult(buffer));

      const result = await handler.ingest(ctx);

      expect(handler.sourceKey).toBe(SOURCE_KEYS.MALAGA_NEIGHBOURHOODS);
      expect(result.status).toBe('success');
      expect(result.httpStatus).toBe(200);
      expect(result.attempts).toBe(1);
      expect(result.contentHash).toBe(computeSha256(buffer));
      expect(result.recordsRead).toBe(4);
      expect(result.recordsWritten).toBe(3);
      expect(result.dataAsOf?.toISOString()).toBe('2026-12-01T06:00:00.000Z');

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      // 1 DELETE + 3 INSERT (tras fusionar el duplicado NUMBARRIO=58)
      expect(executedQueries).toHaveLength(4);
      expect(executedQueries[0]?.sql).toContain('DELETE FROM "neighbourhood"');

      for (const insertQuery of executedQueries.slice(1)) {
        expect(insertQuery.sql).toContain('INSERT INTO "neighbourhood"');
        expect(insertQuery.sql).toContain(
          'ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(?), 4326)))',
        );
      }

      const centroInsert = executedQueries.find(
        (query) => query.values[0] === '58',
      );
      expect(centroInsert).toBeDefined();
      expect(centroInsert?.values[1]).toBe('CENTRO HISTORICO');
      const centroGeoJson = JSON.parse(String(centroInsert?.values[4])) as {
        type: string;
        coordinates: unknown[];
      };
      expect(centroGeoJson.type).toBe('MultiPolygon');
      expect(centroGeoJson.coordinates).toHaveLength(2);
    });

    it('devuelve skipped sin abrir transaccion cuando el hash SHA-256 no ha cambiado', async () => {
      const buffer = loadFixture('barrios-sample.geojson');
      const hash = computeSha256(buffer);
      const lastModified = new Date('2026-12-02T08:00:00.000Z');
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new MalagaNeighbourhoodsHandler(prisma);
      const ctx = createRunContext(
        createFetchResult(buffer, { lastModified }),
        { lastContentHash: hash },
      );

      const result = await handler.ingest(ctx);

      expect(result).toEqual({
        status: 'skipped',
        httpStatus: 200,
        attempts: 1,
        contentHash: hash,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf: lastModified,
      });
      expect(transactionSpy).not.toHaveBeenCalled();
    });

    it('preserva lastDataAsOf en skipped y nunca inventa ctx.now cuando falta Last-Modified', async () => {
      const buffer = loadFixture('barrios-sample.geojson');
      const hash = computeSha256(buffer);
      const previousDataAsOf = new Date('2026-12-01T06:00:00.000Z');
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new MalagaNeighbourhoodsHandler(prisma);

      const withPrevious = await handler.ingest(
        createRunContext(createFetchResult(buffer, { lastModified: null }), {
          lastContentHash: hash,
          lastDataAsOf: previousDataAsOf,
          now: new Date('2026-12-06T12:00:00.000Z'),
        }),
      );
      expect(withPrevious.status).toBe('skipped');
      expect(withPrevious.dataAsOf).toEqual(previousDataAsOf);

      const withoutPrevious = await handler.ingest(
        createRunContext(createFetchResult(buffer, { lastModified: null }), {
          lastContentHash: hash,
          lastDataAsOf: null,
          now: new Date('2026-12-06T12:00:00.000Z'),
        }),
      );
      expect(withoutPrevious.status).toBe('skipped');
      expect(withoutPrevious.dataAsOf).toBeNull();
      expect(transactionSpy).not.toHaveBeenCalled();
    });

    it('rechaza GeoJSON truncado sin invocar $transaction', async () => {
      const buffer = loadFixture('barrios-truncated.geojson');
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new MalagaNeighbourhoodsHandler(prisma);
      const ctx = createRunContext(createFetchResult(buffer));

      await expect(handler.ingest(ctx)).rejects.toThrow(/corrupto o truncado/i);
      expect(transactionSpy).not.toHaveBeenCalled();
    });

    it('rechaza ServiceExceptionReport XML sin invocar $transaction', async () => {
      const buffer = loadFixture('service-exception.xml');
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new MalagaNeighbourhoodsHandler(prisma);
      const ctx = createRunContext(
        createFetchResult(buffer, { contentType: 'application/xml' }),
      );

      await expect(handler.ingest(ctx)).rejects.toThrow(
        /ServiceExceptionReport/i,
      );
      expect(transactionSpy).not.toHaveBeenCalled();
    });
  });
});
