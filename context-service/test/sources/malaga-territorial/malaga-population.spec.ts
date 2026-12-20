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
  MalagaPopulationHandler,
  extractPopulationYear,
  normalizeMalagaPopulationCsv,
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
    contentType: 'text/csv; charset=utf-8',
    attempts: 1,
    lastModified: null,
    etag: null,
    finalUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_POPULATION],
    ...overrides,
  };
}

function createMockPrisma(): {
  prisma: PrismaService;
  transactionSpy: ReturnType<typeof vi.fn>;
  deleteManySpy: ReturnType<typeof vi.fn>;
  createManySpy: ReturnType<typeof vi.fn>;
} {
  const deleteManySpy = vi.fn(async () => ({ count: 3 }));
  const createManySpy = vi.fn(async () => ({ count: 3 }));

  const tx = {
    populationStat: {
      deleteMany: deleteManySpy,
      createMany: createManySpy,
    },
  };

  const transactionSpy = vi.fn(
    async (callback: (client: typeof tx) => Promise<void>) => {
      await callback(tx);
    },
  );

  const prisma = {
    $transaction: transactionSpy,
  } as unknown as PrismaService;

  return { prisma, transactionSpy, deleteManySpy, createManySpy };
}

function createRunContext(
  fetchResult: HttpFetchResult,
  overrides: Partial<SourceRunContext> = {},
): SourceRunContext {
  const http: HttpFetcher = {
    fetchBuffer: vi.fn(async () => fetchResult),
  };

  return {
    sourceKey: SOURCE_KEYS.MALAGA_POPULATION,
    datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_POPULATION],
    lastContentHash: null,
    now: new Date('2026-12-06T10:00:00.000Z'),
    http,
    ...overrides,
  };
}

describe('Padron municipal por barrios de Malaga (normalizador y handler)', () => {
  describe('extractPopulationYear', () => {
    it('extrae el ano de la URL /padron/YYYY/, de Last-Modified o usa 2021 por defecto', () => {
      expect(
        extractPopulationYear(
          'https://datosabiertos.malaga.eu/recursos/demografia/padron/2021/padronbarrios.csv',
        ),
      ).toBe(2021);

      expect(
        extractPopulationYear(
          'https://datosabiertos.malaga.eu/recursos/demografia/padron/2024/padronbarrios.csv',
          new Date('2025-02-10T00:00:00.000Z'),
        ),
      ).toBe(2024);

      expect(
        extractPopulationYear(
          'https://datosabiertos.malaga.eu/recursos/demografia/padronbarrios.csv',
          new Date('2023-06-01T00:00:00.000Z'),
        ),
      ).toBe(2023);

      expect(
        extractPopulationYear(
          'https://datosabiertos.malaga.eu/recursos/demografia/padronbarrios.csv',
          null,
        ),
      ).toBe(2021);
    });
  });

  describe('normalizeMalagaPopulationCsv', () => {
    it('agrega microdatos del padron 2021 por BARRIO y SEXO (1 hombre, 6 mujer)', () => {
      const buffer = loadFixture('padron-2021-sample.csv');

      const result = normalizeMalagaPopulationCsv(buffer, {
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_POPULATION],
        lastModified: null,
      });

      expect(result.year).toBe(2021);
      expect(result.recordsRead).toBe(13);
      expect(result.dataAsOf.toISOString()).toBe('2021-01-01T00:00:00.000Z');
      expect(result.items).toEqual([
        {
          neighbourhoodCode: '58',
          year: 2021,
          totalPopulation: 7,
          menPopulation: 3,
          womenPopulation: 4,
        },
        {
          neighbourhoodCode: '307',
          year: 2021,
          totalPopulation: 3,
          menPopulation: 2,
          womenPopulation: 1,
        },
        {
          neighbourhoodCode: '517',
          year: 2021,
          totalPopulation: 3,
          menPopulation: 1,
          womenPopulation: 2,
        },
      ]);
    });

    it('soporta CSV preagregado con punto y coma, BOM UTF-8 y CRLF', () => {
      const raw = loadFixture('padron-aggregated-sample.csv')
        .toString('utf8')
        .replace(/\r?\n/g, '\r\n');
      const withBom = Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(raw, 'utf8'),
      ]);
      const lastModified = new Date('2024-03-15T12:00:00.000Z');

      const result = normalizeMalagaPopulationCsv(withBom, {
        datasetUrl:
          'https://datosabiertos.malaga.eu/recursos/demografia/padron/2024/padronbarrios.csv',
        lastModified,
      });

      expect(result.year).toBe(2024);
      expect(result.recordsRead).toBe(3);
      expect(result.dataAsOf).toBe(lastModified);
      expect(result.items).toEqual([
        {
          neighbourhoodCode: '58',
          year: 2024,
          totalPopulation: 4520,
          menPopulation: 2180,
          womenPopulation: 2340,
        },
        {
          neighbourhoodCode: '307',
          year: 2024,
          totalPopulation: 910,
          menPopulation: 460,
          womenPopulation: 450,
        },
        {
          neighbourhoodCode: '517',
          year: 2024,
          totalPopulation: 12400,
          menPopulation: 6050,
          womenPopulation: 6350,
        },
      ]);
    });

    it('maneja campos RFC-4180 con comas y comillas escapadas dentro de valores citados', () => {
      const csv = Buffer.from(
        [
          '"NOTA","SEXO","BARRIO"',
          '"Vecino, ""especial""","1","58"',
          '"Otra, nota","6","58"',
        ].join('\r\n'),
        'utf8',
      );

      const result = normalizeMalagaPopulationCsv(csv, {
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_POPULATION],
      });

      expect(result.items).toEqual([
        {
          neighbourhoodCode: '58',
          year: 2021,
          totalPopulation: 2,
          menPopulation: 1,
          womenPopulation: 1,
        },
      ]);
    });

    it('rechaza archivos vacios, XML de error, CSV sin BARRIO, comillas sin cerrar o sin barrios validos', () => {
      const opts = {
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.MALAGA_POPULATION],
      };

      expect(() =>
        normalizeMalagaPopulationCsv(Buffer.from('   \r\n  ', 'utf8'), opts),
      ).toThrow(/vacio/i);

      expect(() =>
        normalizeMalagaPopulationCsv(
          loadFixture('service-exception.xml'),
          opts,
        ),
      ).toThrow(/ServiceExceptionReport/i);

      expect(() =>
        normalizeMalagaPopulationCsv(
          Buffer.from('<html><body>502 Bad Gateway</body></html>', 'utf8'),
          opts,
        ),
      ).toThrow(/XML o HTML/i);

      expect(() =>
        normalizeMalagaPopulationCsv(
          Buffer.from('"NHOP","EDAD","SEXO"\n"1","30","1"\n', 'utf8'),
          opts,
        ),
      ).toThrow(/columna requerida BARRIO/i);

      expect(() =>
        normalizeMalagaPopulationCsv(
          Buffer.from('"SEXO","BARRIO"\n"1","58\n', 'utf8'),
          opts,
        ),
      ).toThrow(/comillas sin cerrar/i);

      expect(() =>
        normalizeMalagaPopulationCsv(
          Buffer.from('"SEXO","BARRIO"\n"1","   "\n', 'utf8'),
          opts,
        ),
      ).toThrow(/ningun barrio valido/i);
    });
  });

  describe('MalagaPopulationHandler', () => {
    it('reemplaza solo el ano procesado e inserta agregados en population_stat dentro de una transaccion', async () => {
      const buffer = loadFixture('padron-2021-sample.csv');
      const lastModified = new Date('2022-04-20T09:15:00.000Z');
      const { prisma, transactionSpy, deleteManySpy, createManySpy } =
        createMockPrisma();
      const handler = new MalagaPopulationHandler(prisma);
      const ctx = createRunContext(createFetchResult(buffer, { lastModified }));

      const result = await handler.ingest(ctx);

      expect(handler.sourceKey).toBe(SOURCE_KEYS.MALAGA_POPULATION);
      expect(result.status).toBe('success');
      expect(result.httpStatus).toBe(200);
      expect(result.attempts).toBe(1);
      expect(result.contentHash).toBe(computeSha256(buffer));
      expect(result.recordsRead).toBe(13);
      expect(result.recordsWritten).toBe(3);
      expect(result.dataAsOf).toBe(lastModified);

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(deleteManySpy).toHaveBeenCalledWith({ where: { year: 2021 } });
      expect(createManySpy).toHaveBeenCalledTimes(1);

      const createArgs = createManySpy.mock.calls[0]?.[0] as {
        data: Array<{
          neighbourhoodCode: string;
          year: number;
          totalPopulation: number;
          menPopulation: number | null;
          womenPopulation: number | null;
          dataAsOf: Date;
          updatedAt: Date;
        }>;
      };
      expect(createArgs.data).toHaveLength(3);
      expect(createArgs.data[0]).toEqual({
        neighbourhoodCode: '58',
        year: 2021,
        totalPopulation: 7,
        menPopulation: 3,
        womenPopulation: 4,
        dataAsOf: lastModified,
        updatedAt: ctx.now,
      });
    });

    it('devuelve skipped sin abrir transaccion cuando el hash SHA-256 no cambia', async () => {
      const buffer = loadFixture('padron-2021-sample.csv');
      const hash = computeSha256(buffer);
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new MalagaPopulationHandler(prisma);
      const ctx = createRunContext(createFetchResult(buffer), {
        lastContentHash: hash,
      });

      const result = await handler.ingest(ctx);

      expect(result).toEqual({
        status: 'skipped',
        httpStatus: 200,
        attempts: 1,
        contentHash: hash,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf: new Date('2021-01-01T00:00:00.000Z'),
      });
      expect(transactionSpy).not.toHaveBeenCalled();
    });

    it('rechaza CSV malformado, vacio o XML sin invocar $transaction', async () => {
      const invalidBuffers = [
        Buffer.from('', 'utf8'),
        loadFixture('service-exception.xml'),
        Buffer.from('"COL_A","COL_B"\n"1","2"\n', 'utf8'),
      ];

      for (const buffer of invalidBuffers) {
        const { prisma, transactionSpy } = createMockPrisma();
        const handler = new MalagaPopulationHandler(prisma);
        const ctx = createRunContext(createFetchResult(buffer));

        await expect(handler.ingest(ctx)).rejects.toThrow();
        expect(transactionSpy).not.toHaveBeenCalled();
      }
    });
  });
});
