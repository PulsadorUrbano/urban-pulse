import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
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
  isTarBuffer,
  parseAemetCapXmlBatch,
  parseAemetWarningBatchFromBuffer,
  parseAemetWarningsFromBuffer,
  parseCapPolygonsToMultiPolygon,
  parseCapReferences,
} from '../../../src/sources/aemet/index.js';

function createMockConfig(
  values: Readonly<Record<string, string | number | undefined>>,
): ConfigService {
  return {
    get: <T>(key: string): T | undefined => values[key] as T | undefined,
  } as unknown as ConfigService;
}

interface RawQueryCapture {
  readonly sql: string;
  readonly values: readonly unknown[];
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
  readonly executedQueries: RawQueryCapture[];
} {
  const executedQueries: RawQueryCapture[] = [];
  const tx: WarningTxMock = {
    $executeRaw: vi.fn(
      async (strings: TemplateStringsArray, ...values: unknown[]) => {
        executedQueries.push({
          sql: strings.join('?'),
          values,
        });
        return 1;
      },
    ),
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
  return { prisma, tx, transactionSpy, executedQueries };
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

  describe('parseCapReferences', () => {
    it('extrae identificadores CAP unicos desde triplas sender,identifier,sent omitiendo el propio id', () => {
      const refs = parseCapReferences(
        'https://www.aemet.es/documentos_d/eltiempo/prediccion/avisos/ayuda/CAP_AEMET.pdf,2.49.0.0.724.0.1.20261206080000.612903,2026-12-06T07:00:00+00:00 sender,2.49.0.0.724.0.1.20261206090000.612903,2026-12-06T08:00:00+00:00 sender,2.49.0.0.724.0.1.20261206080000.612903,2026-12-06T07:00:00+00:00',
        '2.49.0.0.724.0.1.20261206090000.612903',
      );

      expect(refs).toEqual(['2.49.0.0.724.0.1.20261206080000.612903']);
    });
  });

  describe('parseAemetWarningsFromBuffer y parseAemetCapXmlBatch', () => {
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
        msgType: 'Alert',
        references: [],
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
        msgType: 'Alert',
        references: [],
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

    it('interpreta CAP Update con references devolviendo el aviso actualizado y la transicion de sustitucion', () => {
      const updateXml = `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>2.49.0.0.724.0.1.20261206100000.612903</identifier>
          <sender>aemet@aemet.es</sender>
          <sent>2026-12-06T10:00:00+00:00</sent>
          <status>Actual</status>
          <msgType>Update</msgType>
          <references>aemet@aemet.es,2.49.0.0.724.0.1.20261206080000.612903,2026-12-06T07:00:00+00:00</references>
          <info>
            <language>es-ES</language>
            <event>Lluvias</event>
            <urgency>Immediate</urgency>
            <severity>Severe</severity>
            <certainty>Observed</certainty>
            <effective>2026-12-06T10:00:00+00:00</effective>
            <onset>2026-12-06T10:00:00+00:00</onset>
            <expires>2026-12-06T20:00:00+00:00</expires>
            <headline>Aviso naranja actualizado por lluvias en Sol y Guadalhorce</headline>
            <parameter>
              <valueName>AEMET-Meteoalerta nivel</valueName>
              <value>naranja</value>
            </parameter>
            <area>
              <areaDesc>Sol y Guadalhorce</areaDesc>
              <geocode>
                <valueName>AEMET-Meteoalerta zona</valueName>
                <value>612903</value>
              </geocode>
            </area>
          </info>
        </alert>`;

      const batch = parseAemetCapXmlBatch(updateXml);

      expect(batch.warnings).toHaveLength(1);
      expect(batch.warnings[0]).toMatchObject({
        capIdentifier: '2.49.0.0.724.0.1.20261206100000.612903',
        msgType: 'Update',
        references: ['2.49.0.0.724.0.1.20261206080000.612903'],
        level: 'naranja',
        severity: 'Severe',
      });
      expect(batch.transitions).toEqual([
        {
          capIdentifier: '2.49.0.0.724.0.1.20261206100000.612903',
          msgType: 'Update',
          sentAt: new Date('2026-12-06T10:00:00.000Z'),
          referencedIdentifiers: ['2.49.0.0.724.0.1.20261206080000.612903'],
        },
      ]);
      expect(batch.latestSentAt).toEqual(new Date('2026-12-06T10:00:00.000Z'));
    });

    it('interpreta CAP Cancel sin bloque <info> generando la transicion de cancelacion', () => {
      const cancelXml = `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>2.49.0.0.724.0.1.20261206110000.612903.CANCEL</identifier>
          <sender>aemet@aemet.es</sender>
          <sent>2026-12-06T11:00:00+00:00</sent>
          <status>Actual</status>
          <msgType>Cancel</msgType>
          <references>aemet@aemet.es,2.49.0.0.724.0.1.20261206100000.612903,2026-12-06T10:00:00+00:00</references>
        </alert>`;

      const batch = parseAemetWarningBatchFromBuffer(
        Buffer.from(cancelXml, 'utf8'),
        'application/xml',
      );

      expect(batch.warnings).toHaveLength(0);
      expect(batch.transitions).toEqual([
        {
          capIdentifier: '2.49.0.0.724.0.1.20261206110000.612903.CANCEL',
          msgType: 'Cancel',
          sentAt: new Date('2026-12-06T11:00:00.000Z'),
          referencedIdentifiers: ['2.49.0.0.724.0.1.20261206100000.612903'],
        },
      ]);
      expect(batch.latestSentAt).toEqual(new Date('2026-12-06T11:00:00.000Z'));
    });

    it('descarta mensajes CAP que no son Actual o cuyo msgType es Ack/Error', () => {
      const testStatusXml = `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>test-1</identifier>
          <sent>2026-12-06T11:00:00+00:00</sent>
          <status>Test</status>
          <msgType>Alert</msgType>
        </alert>`;
      const ackXml = `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>ack-1</identifier>
          <sent>2026-12-06T11:00:00+00:00</sent>
          <status>Actual</status>
          <msgType>Ack</msgType>
        </alert>`;

      expect(parseAemetCapXmlBatch(testStatusXml)).toEqual({
        warnings: [],
        transitions: [],
        latestSentAt: null,
      });
      expect(parseAemetCapXmlBatch(ackXml)).toEqual({
        warnings: [],
        transitions: [],
        latestSentAt: null,
      });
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

    it('extrae avisos CAP de Malaga cuando AEMET entrega un archivo TAR sin comprimir', () => {
      const tarGzBuffer = readFileSync(
        resolve('test/fixtures/aemet/warnings-area-61.tar.gz'),
      );
      const plainTarBuffer = gunzipSync(tarGzBuffer);

      expect(isTarBuffer(plainTarBuffer)).toBe(true);
      expect(isTarBuffer(tarGzBuffer)).toBe(false);

      const batch = parseAemetWarningBatchFromBuffer(
        plainTarBuffer,
        'application/x-gtar;charset=ISO-8859-15',
      );
      expect(batch.warnings).toHaveLength(2);
      expect(batch.warnings.map((w) => w.areaCode)).toEqual([
        '612903',
        '612904',
      ]);
      expect(batch.latestSentAt?.toISOString()).toBe(
        '2026-12-06T07:30:00.000Z',
      );
    });

    it('marca como sustituidos los avisos referenciados por un CAP Update manteniendo el historico', async () => {
      const config = createMockConfig({
        AEMET_API_KEY: 'clave-prueba',
        WEATHER_RETENTION_DAYS: '60',
      });
      const client = new AemetClientService(config);
      const { prisma, transactionSpy, executedQueries } = createMockPrisma();
      const handler = new AemetWarningHandler(client, prisma, config);

      const updateBuffer = Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>2.49.0.0.724.0.1.20261206100000.612903</identifier>
          <sender>aemet@aemet.es</sender>
          <sent>2026-12-06T10:00:00+00:00</sent>
          <status>Actual</status>
          <msgType>Update</msgType>
          <references>aemet@aemet.es,2.49.0.0.724.0.1.20261206080000.612903,2026-12-06T07:00:00+00:00</references>
          <info>
            <language>es-ES</language>
            <event>Lluvias</event>
            <urgency>Immediate</urgency>
            <severity>Severe</severity>
            <certainty>Observed</certainty>
            <effective>2026-12-06T10:00:00+00:00</effective>
            <onset>2026-12-06T10:00:00+00:00</onset>
            <expires>2026-12-06T20:00:00+00:00</expires>
            <headline>Aviso naranja actualizado por lluvias en Sol y Guadalhorce</headline>
            <area>
              <areaDesc>Sol y Guadalhorce</areaDesc>
              <geocode>
                <valueName>AEMET-Meteoalerta zona</valueName>
                <value>612903</value>
              </geocode>
            </area>
          </info>
        </alert>`,
        'utf8',
      );

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce({
          buffer: Buffer.from(
            JSON.stringify({
              estado: 200,
              descripcion: 'exito',
              datos: 'https://opendata.aemet.es/opendata/sh/avisos-update',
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
          buffer: updateBuffer,
          status: 200,
          contentType: 'application/xml',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: 'https://opendata.aemet.es/opendata/sh/avisos-update',
        });

      const result = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        lastContentHash: null,
        now: new Date('2026-12-06T10:05:00.000Z'),
        http: { fetchBuffer } satisfies HttpFetcher,
      });

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(executedQueries).toHaveLength(2);
      expect(executedQueries[0]?.sql).toContain('INSERT INTO "weather_warning"');
      expect(executedQueries[1]?.sql).toContain('UPDATE "weather_warning"');
      expect(executedQueries[1]?.sql).toContain('"superseded_at"');
      expect(executedQueries[1]?.values).toEqual([
        new Date('2026-12-06T10:00:00.000Z'),
        '2.49.0.0.724.0.1.20261206100000.612903',
        ['2.49.0.0.724.0.1.20261206080000.612903'],
        '2.49.0.0.724.0.1.20261206100000.612903',
        new Date('2026-12-06T10:00:00.000Z'),
      ]);
      expect(result.recordsRead).toBe(1);
      expect(result.recordsWritten).toBe(2);
      expect(result.dataAsOf).toEqual(new Date('2026-12-06T10:00:00.000Z'));
    });

    it('aplica CAP Cancel sin bloque <info> marcando el aviso original como sustituido sin borrar historico', async () => {
      const config = createMockConfig({
        AEMET_API_KEY: 'clave-prueba',
      });
      const client = new AemetClientService(config);
      const { prisma, transactionSpy, executedQueries } = createMockPrisma();
      const handler = new AemetWarningHandler(client, prisma, config);

      const cancelBuffer = Buffer.from(
        `<?xml version="1.0" encoding="UTF-8"?>
        <alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">
          <identifier>2.49.0.0.724.0.1.20261206110000.612903.CANCEL</identifier>
          <sender>aemet@aemet.es</sender>
          <sent>2026-12-06T11:00:00+00:00</sent>
          <status>Actual</status>
          <msgType>Cancel</msgType>
          <references>aemet@aemet.es,2.49.0.0.724.0.1.20261206100000.612903,2026-12-06T10:00:00+00:00</references>
        </alert>`,
        'utf8',
      );

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce({
          buffer: Buffer.from(
            JSON.stringify({
              estado: 200,
              descripcion: 'exito',
              datos: 'https://opendata.aemet.es/opendata/sh/avisos-cancel',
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
          buffer: cancelBuffer,
          status: 200,
          contentType: 'application/xml',
          attempts: 1,
          lastModified: null,
          etag: null,
          finalUrl: 'https://opendata.aemet.es/opendata/sh/avisos-cancel',
        });

      const result = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        lastContentHash: null,
        now: new Date('2026-12-06T11:05:00.000Z'),
        http: { fetchBuffer } satisfies HttpFetcher,
      });

      expect(transactionSpy).toHaveBeenCalledTimes(1);
      expect(executedQueries).toHaveLength(1);
      expect(executedQueries[0]?.sql).toContain('UPDATE "weather_warning"');
      expect(executedQueries[0]?.values).toEqual([
        new Date('2026-12-06T11:00:00.000Z'),
        '2.49.0.0.724.0.1.20261206110000.612903.CANCEL',
        ['2.49.0.0.724.0.1.20261206100000.612903'],
        '2.49.0.0.724.0.1.20261206110000.612903.CANCEL',
        new Date('2026-12-06T11:00:00.000Z'),
      ]);
      expect(result.recordsRead).toBe(1);
      expect(result.recordsWritten).toBe(1);
      expect(result.dataAsOf).toEqual(new Date('2026-12-06T11:00:00.000Z'));
    });

    it('preserva dataAsOf real en skipped cuando el hash no cambia sin usar ctx.now', async () => {
      const config = createMockConfig({ AEMET_API_KEY: 'clave-prueba' });
      const client = new AemetClientService(config);
      const { prisma, transactionSpy } = createMockPrisma();
      const handler = new AemetWarningHandler(client, prisma, config);

      const hash = computeSha256(tarGzBuffer);
      const now = new Date('2026-12-06T12:00:00.000Z');
      const previousDataAsOf = new Date('2026-12-06T07:30:00.000Z');

      const buildFetchBuffer = () =>
        vi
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

      const withPrevious = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        lastContentHash: hash,
        lastDataAsOf: previousDataAsOf,
        now,
        http: { fetchBuffer: buildFetchBuffer() } satisfies HttpFetcher,
      });

      expect(withPrevious.status).toBe('skipped');
      expect(withPrevious.dataAsOf).toEqual(previousDataAsOf);
      expect(withPrevious.dataAsOf).not.toEqual(now);

      const withoutPrevious = await handler.ingest({
        sourceKey: SOURCE_KEYS.AEMET_WARNING,
        datasetUrl: DEFAULT_SOURCE_URLS[SOURCE_KEYS.AEMET_WARNING],
        lastContentHash: hash,
        lastDataAsOf: null,
        now,
        http: { fetchBuffer: buildFetchBuffer() } satisfies HttpFetcher,
      });

      expect(withoutPrevious.status).toBe('skipped');
      expect(withoutPrevious.dataAsOf).toEqual(
        new Date('2026-12-06T07:30:00.000Z'),
      );
      expect(withoutPrevious.dataAsOf).not.toEqual(now);
      expect(transactionSpy).not.toHaveBeenCalled();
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
