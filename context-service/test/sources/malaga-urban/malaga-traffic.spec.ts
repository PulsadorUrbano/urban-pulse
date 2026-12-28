import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  computeSha256,
  SOURCE_KEYS,
  type HttpFetchResult,
  type SourceRunContext,
} from '../../../src/contracts/index.js';
import type { Prisma } from '../../../src/generated/prisma/client.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';
import {
  MalagaTrafficHandler,
  normalizeMalagaTrafficDataset,
} from '../../../src/sources/malaga-urban/index.js';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = join(CURRENT_DIR, '..', '..', 'fixtures', 'malaga-urban');

function readFixture(filename: string): Buffer {
  return readFileSync(join(FIXTURES_DIR, filename));
}

interface CapturedSqlCall {
  readonly sql: string;
  readonly values: readonly unknown[];
}

function captureExecuteRawCall(
  firstArg: TemplateStringsArray | Prisma.Sql,
  restValues: readonly unknown[],
): CapturedSqlCall {
  if (Array.isArray(firstArg)) {
    return {
      sql: firstArg.join('?'),
      values: restValues,
    };
  }
  const sqlObj = firstArg as Prisma.Sql;
  return {
    sql: sqlObj.sql,
    values: sqlObj.values,
  };
}

function createMockPrisma() {
  const executedCalls: CapturedSqlCall[] = [];
  const executeRaw = vi.fn(
    (
      firstArg: TemplateStringsArray | Prisma.Sql,
      ...restValues: unknown[]
    ): Promise<number> => {
      executedCalls.push(captureExecuteRawCall(firstArg, restValues));
      return Promise.resolve(1);
    },
  );

  const tx = {
    $executeRaw: executeRaw,
  };

  const transaction = vi.fn(
    async <T>(
      callback: (client: typeof tx) => Promise<T>,
      _options?: unknown,
    ): Promise<T> => callback(tx),
  );

  const prisma = {
    $transaction: transaction,
  } as unknown as PrismaService;

  return { prisma, transaction, executeRaw, executedCalls };
}

function createRunContext(
  buffer: Buffer,
  overrides?: {
    readonly lastContentHash?: string | null;
    readonly lastModified?: Date | null;
    readonly now?: Date;
  },
): SourceRunContext {
  const now = overrides?.now ?? new Date('2026-12-06T12:00:00.000Z');
  const fetchResult: HttpFetchResult = {
    buffer,
    status: 200,
    contentType: 'application/geo+json',
    attempts: 1,
    lastModified: overrides?.lastModified ?? null,
    etag: null,
    finalUrl:
      'https://datosabiertos.malaga.eu/recursos/transporte/trafico/da_cortesTrafico-4326.geojson',
  };

  return {
    sourceKey: SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS,
    datasetUrl: fetchResult.finalUrl,
    lastContentHash: overrides?.lastContentHash ?? null,
    now,
    http: {
      fetchBuffer: vi.fn(() => Promise.resolve(fetchResult)),
    },
  };
}

describe('Ingesta de cortes de trafico de Malaga (#242)', () => {
  describe('normalizeMalagaTrafficDataset', () => {
    it('convierte geometrias 3D a 2D, convierte DESDE/HASTA (CET y CEST) a UTC y limpia textos', () => {
      const buffer = readFixture('da_cortesTrafico-sample.geojson');
      const result = normalizeMalagaTrafficDataset(buffer);

      expect(result.recordsRead).toBe(3);
      expect(result.skippedCount).toBe(0);
      expect(result.records).toHaveLength(3);

      const first = result.records[0];
      expect(first).toBeDefined();
      expect(first?.externalId).toBe('79224');
      expect(first?.title).toBe(
        'Ocupacion de calzada por trabajos de canalizacion',
      );
      expect(first?.restrictionType).toBe('Obras');
      expect(first?.affectation).toBe('Ocupacion de calzada');
      expect(first?.street).toBe('PASEO DE SALVADOR RUEDA, 13');
      expect(first?.schedule).toBeNull();
      // 29/10/2025 esta en CET (+01:00) y 29/03/2027 en CEST (+02:00)
      expect(first?.startsAt?.toISOString()).toBe('2025-10-29T08:30:00.000Z');
      expect(first?.endsAt?.toISOString()).toBe('2027-03-29T16:00:00.000Z');
      expect(first?.geometry).toEqual({
        type: 'Point',
        coordinates: [-4.39951767, 36.72377581],
      });
      expect(first?.properties).toMatchObject({
        ID: 79224,
        DIRECCION: 'PASEO DE SALVADOR RUEDA, 13',
      });

      const second = result.records[1];
      expect(second?.externalId).toBe('80115');
      expect(second?.schedule).toBe('08:00 a 20:30');
      // 15/07/2026 y 20/07/2026 en horario de verano CEST (+02:00)
      expect(second?.startsAt?.toISOString()).toBe('2026-07-15T06:00:00.000Z');
      expect(second?.endsAt?.toISOString()).toBe('2026-07-20T18:30:00.000Z');
      expect(second?.geometry).toEqual({
        type: 'LineString',
        coordinates: [
          [-4.421412, 36.721274],
          [-4.420105, 36.721891],
        ],
      });

      const third = result.records[2];
      expect(third?.externalId).toBe('80290');
      // DESCRIPCION vacia -> usa NOMBRE como titulo
      expect(third?.title).toBe('AFECTACION_EVENTO_01');
      expect(third?.schedule).toBeNull();
      expect(third?.startsAt?.toISOString()).toBe('2026-01-10T09:00:00.000Z');
      expect(third?.endsAt).toBeNull();
      expect(third?.geometry.type).toBe('Polygon');
    });

    it('deduplica features repetidas por externalId', () => {
      const payload = Buffer.from(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [-4.42, 36.72, 10] },
              properties: { ID: 100, DESCRIPCION: 'Version inicial' },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [-4.41, 36.71, 10] },
              properties: { ID: 100, DESCRIPCION: 'Version actualizada' },
            },
          ],
        }),
        'utf8',
      );

      const result = normalizeMalagaTrafficDataset(payload);
      expect(result.recordsRead).toBe(2);
      expect(result.records).toHaveLength(1);
      expect(result.records[0]?.externalId).toBe('100');
      expect(result.records[0]?.title).toBe('Version actualizada');
    });

    it('rechaza ServiceExceptionReport XML, coleccion vacia, JSON truncado y objetos no FeatureCollection', () => {
      expect(() =>
        normalizeMalagaTrafficDataset(readFixture('service-exception-rsu.xml')),
      ).toThrow(/ServiceExceptionReport/i);

      expect(() =>
        normalizeMalagaTrafficDataset(
          readFixture('empty-feature-collection.geojson'),
        ),
      ).toThrow(/vacio/i);

      expect(() =>
        normalizeMalagaTrafficDataset(
          Buffer.from('{"type":"FeatureCollection","features":[', 'utf8'),
        ),
      ).toThrow(/malformado|truncado/i);

      expect(() =>
        normalizeMalagaTrafficDataset(
          Buffer.from('{"type":"Feature","geometry":null}', 'utf8'),
        ),
      ).toThrow(/FeatureCollection/i);
    });

    it('aborta si ninguna feature del FeatureCollection es geometricamente valida', () => {
      const payload = Buffer.from(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [370000, 4065000] },
              properties: { ID: 999 },
            },
          ],
        }),
        'utf8',
      );

      expect(() => normalizeMalagaTrafficDataset(payload)).toThrow(
        /ninguna feature valida/i,
      );
    });
  });

  describe('MalagaTrafficHandler', () => {
    it('reemplaza traffic_restriction dentro de una transaccion usando ST_SetSRID(ST_GeomFromGeoJSON(...), 4326)', async () => {
      const buffer = readFixture('da_cortesTrafico-sample.geojson');
      const lastModified = new Date('2026-12-06T08:00:00.000Z');
      const ctx = createRunContext(buffer, { lastModified });
      const { prisma, transaction, executedCalls } = createMockPrisma();
      const handler = new MalagaTrafficHandler(prisma);

      const result = await handler.ingest(ctx);

      expect(handler.sourceKey).toBe(SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS);
      expect(result).toEqual({
        status: 'success',
        httpStatus: 200,
        attempts: 1,
        contentHash: computeSha256(buffer),
        recordsRead: 3,
        recordsWritten: 3,
        dataAsOf: lastModified,
      });

      expect(transaction).toHaveBeenCalledTimes(1);
      expect(executedCalls).toHaveLength(2);
      expect(executedCalls[0]?.sql).toContain(
        'DELETE FROM "traffic_restriction"',
      );
      expect(executedCalls[1]?.sql).toContain(
        'INSERT INTO "traffic_restriction"',
      );
      expect(executedCalls[1]?.sql).toContain(
        'ST_SetSRID(ST_GeomFromGeoJSON(?), 4326)',
      );
      expect(executedCalls[1]?.values).toContain(
        JSON.stringify({
          type: 'Point',
          coordinates: [-4.39951767, 36.72377581],
        }),
      );
    });

    it('devuelve status skipped sin abrir transaccion cuando el hash SHA-256 no ha cambiado', async () => {
      const buffer = readFixture('da_cortesTrafico-sample.geojson');
      const expectedHash = computeSha256(buffer);
      const ctx = createRunContext(buffer, { lastContentHash: expectedHash });
      const { prisma, transaction } = createMockPrisma();
      const handler = new MalagaTrafficHandler(prisma);

      const result = await handler.ingest(ctx);

      expect(result.status).toBe('skipped');
      expect(result.contentHash).toBe(expectedHash);
      expect(result.recordsRead).toBe(0);
      expect(result.recordsWritten).toBe(0);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('rechaza ServiceExceptionReport XML sin invocar $transaction para preservar datos previos', async () => {
      const xmlBuffer = readFixture('service-exception-rsu.xml');
      const ctx = createRunContext(xmlBuffer);
      const { prisma, transaction } = createMockPrisma();
      const handler = new MalagaTrafficHandler(prisma);

      await expect(handler.ingest(ctx)).rejects.toThrow(
        /ServiceExceptionReport/i,
      );
      expect(transaction).not.toHaveBeenCalled();
    });

    it('rechaza FeatureCollection vacio sin invocar $transaction para preservar datos previos', async () => {
      const emptyBuffer = readFixture('empty-feature-collection.geojson');
      const ctx = createRunContext(emptyBuffer);
      const { prisma, transaction } = createMockPrisma();
      const handler = new MalagaTrafficHandler(prisma);

      await expect(handler.ingest(ctx)).rejects.toThrow(/vacio/i);
      expect(transaction).not.toHaveBeenCalled();
    });
  });
});
