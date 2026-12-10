import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import {
  computeSha256,
  SOURCE_KEYS,
  type HttpFetchResult,
  type SourceKey,
  type SourceRunContext,
} from '../../../src/contracts/index.js';
import type { Prisma } from '../../../src/generated/prisma/client.js';
import { PrismaService } from '../../../src/prisma/prisma.service.js';
import {
  MalagaContainersGlassHandler,
  MalagaContainersPackagingHandler,
  MalagaContainersPaperHandler,
  MalagaContainersRsuHandler,
  MalagaDrinkingFountainsHandler,
  MalagaTrafficHandler,
  MalagaUrbanModule,
  normalizeMalagaUrbanFeatureDataset,
  type BaseMalagaUrbanFeatureHandler,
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
  sourceKey: SourceKey,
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
    finalUrl: `https://datosabiertos.malaga.eu/recursos/${sourceKey}.geojson`,
  };

  return {
    sourceKey,
    datasetUrl: fetchResult.finalUrl,
    lastContentHash: overrides?.lastContentHash ?? null,
    now,
    http: {
      fetchBuffer: vi.fn(() => Promise.resolve(fetchResult)),
    },
  };
}

describe('Ingesta de activos urbanos de Malaga (#242)', () => {
  describe('normalizeMalagaUrbanFeatureDataset', () => {
    it('normaliza contenedores de vidrio (2D y 3D a Point 2D) limpiando textos y propiedades', () => {
      const buffer = readFixture('da_amb_contenedoresvidrio-sample.geojson');
      const result = normalizeMalagaUrbanFeatureDataset(
        buffer,
        SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
      );

      expect(result.recordsRead).toBe(2);
      expect(result.skippedCount).toBe(0);
      expect(result.records).toHaveLength(2);

      expect(result.records[0]).toEqual({
        externalId: '10867',
        name: 'MLG0365',
        address: 'Cerrado de Calderon',
        geometry: { type: 'Point', coordinates: [-4.381738, 36.725295] },
        properties: {
          ogc_fid: 10867,
          name: 'MLG0365',
          description: 'Cerrado de Calderon',
          referencia: 'MLG0365',
          direccion: 'Cerrado de Calderon',
        },
      });

      expect(result.records[1]?.externalId).toBe('10868');
      expect(result.records[1]?.name).toBe('MLG0366');
      expect(result.records[1]?.address).toBe('Calle Larios, 4');
      expect(result.records[1]?.geometry).toEqual({
        type: 'Point',
        coordinates: [-4.421412, 36.721274],
      });
    });

    it('normaliza fuentes de agua potable con alias flexibles (ID, feature.id, NOMBRE, DIRECCION/DESCRIPCION)', () => {
      const buffer = readFixture('da_medioAmbiente_fuentes-sample.geojson');
      const result = normalizeMalagaUrbanFeatureDataset(
        buffer,
        SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS,
      );

      expect(result.recordsRead).toBe(2);
      expect(result.records).toHaveLength(2);

      expect(result.records[0]?.externalId).toBe('401');
      expect(result.records[0]?.name).toBe('Fuente Parque de Malaga');
      expect(result.records[0]?.address).toBe('Paseo del Parque, s/n');
      expect(result.records[0]?.geometry).toEqual({
        type: 'Point',
        coordinates: [-4.41621, 36.71864],
      });

      expect(result.records[1]?.externalId).toBe(
        'da_medioAmbiente_fuentes.fid-402',
      );
      expect(result.records[1]?.name).toBe('Fuente Paseo Maritimo');
      expect(result.records[1]?.address).toBe(
        'Junto al paseo maritimo Ciudad de Melilla',
      );
    });

    it('rechaza geometrias no puntuales y coordenadas fuera de rango WGS84', () => {
      const polygonOnly = Buffer.from(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: {
                type: 'Polygon',
                coordinates: [
                  [
                    [-4.45, 36.7],
                    [-4.4, 36.7],
                    [-4.4, 36.75],
                    [-4.45, 36.7],
                  ],
                ],
              },
              properties: { ogc_fid: 1 },
            },
          ],
        }),
        'utf8',
      );

      expect(() =>
        normalizeMalagaUrbanFeatureDataset(polygonOnly, 'test_polygon'),
      ).toThrow(/geometria Point/i);

      const outOfRange = Buffer.from(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [370000, 4065000] },
              properties: { ogc_fid: 2 },
            },
          ],
        }),
        'utf8',
      );

      expect(() =>
        normalizeMalagaUrbanFeatureDataset(outOfRange, 'test_wgs84'),
      ).toThrow(/WGS84/i);
    });

    it('deduplica activos urbanos por externalId y rechaza XML o colecciones vacias', () => {
      const duplicated = Buffer.from(
        JSON.stringify({
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [-4.41, 36.72] },
              properties: { ogc_fid: 77, name: 'C1' },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [-4.42, 36.73] },
              properties: { ogc_fid: 77, name: 'C1-actualizado' },
            },
          ],
        }),
        'utf8',
      );

      const deduped = normalizeMalagaUrbanFeatureDataset(duplicated);
      expect(deduped.recordsRead).toBe(2);
      expect(deduped.records).toHaveLength(1);
      expect(deduped.records[0]?.name).toBe('C1-actualizado');

      expect(() =>
        normalizeMalagaUrbanFeatureDataset(
          readFixture('service-exception-rsu.xml'),
        ),
      ).toThrow(/ServiceExceptionReport/i);

      expect(() =>
        normalizeMalagaUrbanFeatureDataset(
          readFixture('empty-feature-collection.geojson'),
        ),
      ).toThrow(/vacio/i);
    });
  });

  describe('Handlers de activos urbanos (reemplazo acotado y proteccion ante errores)', () => {
    const handlerMatrix: ReadonlyArray<{
      readonly label: string;
      readonly createHandler: (
        prisma: PrismaService,
      ) => BaseMalagaUrbanFeatureHandler;
      readonly expectedSourceKey: SourceKey;
      readonly expectedFeatureType: string;
      readonly expectedCategory: string;
      readonly fixtureFile: string;
    }> = [
      {
        label: 'MalagaContainersRsuHandler',
        createHandler: (p) => new MalagaContainersRsuHandler(p),
        expectedSourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
        expectedFeatureType: 'container_rsu',
        expectedCategory: 'waste_container',
        fixtureFile: 'da_amb_contenedoresvidrio-sample.geojson',
      },
      {
        label: 'MalagaContainersPackagingHandler',
        createHandler: (p) => new MalagaContainersPackagingHandler(p),
        expectedSourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING,
        expectedFeatureType: 'container_packaging',
        expectedCategory: 'waste_container',
        fixtureFile: 'da_amb_contenedoresvidrio-sample.geojson',
      },
      {
        label: 'MalagaContainersPaperHandler',
        createHandler: (p) => new MalagaContainersPaperHandler(p),
        expectedSourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_PAPER,
        expectedFeatureType: 'container_paper',
        expectedCategory: 'waste_container',
        fixtureFile: 'da_amb_contenedoresvidrio-sample.geojson',
      },
      {
        label: 'MalagaContainersGlassHandler',
        createHandler: (p) => new MalagaContainersGlassHandler(p),
        expectedSourceKey: SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
        expectedFeatureType: 'container_glass',
        expectedCategory: 'waste_container',
        fixtureFile: 'da_amb_contenedoresvidrio-sample.geojson',
      },
      {
        label: 'MalagaDrinkingFountainsHandler',
        createHandler: (p) => new MalagaDrinkingFountainsHandler(p),
        expectedSourceKey: SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS,
        expectedFeatureType: 'drinking_fountain',
        expectedCategory: 'drinking_fountain',
        fixtureFile: 'da_medioAmbiente_fuentes-sample.geojson',
      },
    ];

    it.each(handlerMatrix)(
      '$label reemplaza unicamente su source_key con featureType y category correctos',
      async ({
        createHandler,
        expectedSourceKey,
        expectedFeatureType,
        expectedCategory,
        fixtureFile,
      }) => {
        const buffer = readFixture(fixtureFile);
        const { prisma, transaction, executedCalls } = createMockPrisma();
        const handler = createHandler(prisma);
        const ctx = createRunContext(expectedSourceKey, buffer);

        const result = await handler.ingest(ctx);

        expect(handler.sourceKey).toBe(expectedSourceKey);
        expect(result.status).toBe('success');
        expect(result.recordsRead).toBe(2);
        expect(result.recordsWritten).toBe(2);
        expect(result.contentHash).toBe(computeSha256(buffer));

        expect(transaction).toHaveBeenCalledTimes(1);
        expect(executedCalls).toHaveLength(2);

        // El DELETE debe filtrar estrictamente por source_key
        expect(executedCalls[0]?.sql).toMatch(
          /DELETE FROM "urban_feature"\s+WHERE "source_key" = \?/,
        );
        expect(executedCalls[0]?.values).toEqual([expectedSourceKey]);

        // El INSERT debe usar PostGIS ST_SetSRID(ST_GeomFromGeoJSON(?), 4326) y los metadatos de la fuente
        expect(executedCalls[1]?.sql).toContain('INSERT INTO "urban_feature"');
        expect(executedCalls[1]?.sql).toContain(
          'ST_SetSRID(ST_GeomFromGeoJSON(?), 4326)',
        );
        expect(executedCalls[1]?.values).toContain(expectedSourceKey);
        expect(executedCalls[1]?.values).toContain(expectedFeatureType);
        expect(executedCalls[1]?.values).toContain(expectedCategory);
      },
    );

    it('rechaza XML ServiceExceptionReport en RSU sin abrir $transaction ni borrar datos previos', async () => {
      const xmlBuffer = readFixture('service-exception-rsu.xml');
      const { prisma, transaction } = createMockPrisma();
      const handler = new MalagaContainersRsuHandler(prisma);
      const ctx = createRunContext(
        SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
        xmlBuffer,
      );

      await expect(handler.ingest(ctx)).rejects.toThrow(
        /Feature type DatosAbiertos:da_rsu unknown/i,
      );
      expect(transaction).not.toHaveBeenCalled();
    });

    it('rechaza FeatureCollection vacio en fuentes sin abrir $transaction ni borrar datos previos', async () => {
      const emptyBuffer = readFixture('empty-feature-collection.geojson');
      const { prisma, transaction } = createMockPrisma();
      const handler = new MalagaDrinkingFountainsHandler(prisma);
      const ctx = createRunContext(
        SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS,
        emptyBuffer,
      );

      await expect(handler.ingest(ctx)).rejects.toThrow(/vacio/i);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('devuelve status skipped cuando el hash SHA-256 coincide con lastContentHash', async () => {
      const buffer = readFixture('da_amb_contenedoresvidrio-sample.geojson');
      const hash = computeSha256(buffer);
      const { prisma, transaction } = createMockPrisma();
      const handler = new MalagaContainersGlassHandler(prisma);
      const ctx = createRunContext(
        SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
        buffer,
        { lastContentHash: hash },
      );

      const result = await handler.ingest(ctx);

      expect(result.status).toBe('skipped');
      expect(result.contentHash).toBe(hash);
      expect(result.recordsRead).toBe(0);
      expect(result.recordsWritten).toBe(0);
      expect(transaction).not.toHaveBeenCalled();
    });

    it('resuelve los 6 handlers desde MalagaUrbanModule mediante inyeccion de dependencias NestJS', async () => {
      const { prisma } = createMockPrisma();
      const moduleRef = await Test.createTestingModule({
        imports: [MalagaUrbanModule],
      })
        .useMocker((token) => {
          if (token === PrismaService) {
            return prisma;
          }
          return undefined;
        })
        .compile();

      try {
        expect(moduleRef.get(MalagaTrafficHandler).sourceKey).toBe(
          SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS,
        );
        expect(moduleRef.get(MalagaContainersRsuHandler).sourceKey).toBe(
          SOURCE_KEYS.MALAGA_CONTAINERS_RSU,
        );
        expect(moduleRef.get(MalagaContainersPackagingHandler).sourceKey).toBe(
          SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING,
        );
        expect(moduleRef.get(MalagaContainersPaperHandler).sourceKey).toBe(
          SOURCE_KEYS.MALAGA_CONTAINERS_PAPER,
        );
        expect(moduleRef.get(MalagaContainersGlassHandler).sourceKey).toBe(
          SOURCE_KEYS.MALAGA_CONTAINERS_GLASS,
        );
        expect(moduleRef.get(MalagaDrinkingFountainsHandler).sourceKey).toBe(
          SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS,
        );
      } finally {
        await moduleRef.close();
      }
    });
  });
});
