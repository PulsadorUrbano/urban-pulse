import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import type {
  HttpFetcher,
  HttpFetchOptions,
  HttpFetchResult,
} from '../../../src/contracts/index.js';
import {
  AemetApiError,
  AemetClientService,
  AemetConfigurationError,
  decodeAemetBuffer,
} from '../../../src/sources/aemet/index.js';

function createMockConfig(
  values: Readonly<Record<string, string | number | undefined>>,
): ConfigService {
  return {
    get: <T>(key: string): T | undefined => values[key] as T | undefined,
  } as unknown as ConfigService;
}

function buildFetchResult(
  body: Buffer | string,
  overrides?: Partial<HttpFetchResult>,
): HttpFetchResult {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  return {
    buffer,
    status: 200,
    contentType: 'application/json',
    attempts: 1,
    lastModified: null,
    etag: null,
    finalUrl: 'https://opendata.aemet.es/mock',
    ...overrides,
  };
}

describe('AemetClientService y decodeAemetBuffer', () => {
  const metadataUrl =
    'https://opendata.aemet.es/opendata/api/observacion/convencional/datos/estacion/6155A';
  const datosUrl =
    'https://opendata.aemet.es/opendata/sh/abc123-datos-temporales';

  describe('decodeAemetBuffer', () => {
    it('decodifica correctamente ISO-8859-15 cuando la cabecera indica latin1/iso-8859-15', () => {
      const fixturePath = resolve(
        'test/fixtures/aemet/observation-6155A.iso8859-15.json',
      );
      const rawBuffer = readFileSync(fixturePath);

      const decoded = decodeAemetBuffer(
        rawBuffer,
        'application/json; charset=ISO-8859-15',
      );
      expect(decoded).toContain('MÁLAGA AEROPUERTO');
      expect(decoded).toContain('Málaga - Estación Aeropuerto');
    });

    it('recurre a ISO-8859-15 cuando el buffer no trae charset y falla UTF-8 estricto', () => {
      const fixturePath = resolve(
        'test/fixtures/aemet/observation-6155A.iso8859-15.json',
      );
      const rawBuffer = readFileSync(fixturePath);

      const decoded = decodeAemetBuffer(rawBuffer, null);
      expect(decoded).toContain('MÁLAGA AEROPUERTO');
      expect(decoded).toContain('Málaga - Estación Aeropuerto');
    });

    it('decodifica UTF-8 valido eliminando BOM inicial si existe', () => {
      const utf8WithBom = Buffer.from('\uFEFF{"ciudad":"Málaga"}', 'utf8');
      expect(decodeAemetBuffer(utf8WithBom, 'application/json')).toBe(
        '{"ciudad":"Málaga"}',
      );
    });

    it('repara secuencias UTF-8 embebidas dentro de un JSON ISO-8859-15 mixto de AEMET', () => {
      const origenLatin = Buffer.from(
        '{"origen":{"productor":"Agencia Estatal de Meteorolog\xeda - AEMET. Gobierno de Espa\xf1a","copyright":"\xa9 AEMET. Autorizado el uso de la informaci\xf3n y su reproducci\xf3n"},"nombre":"',
        'latin1',
      );
      const nombreUtf8 = Buffer.from('Málaga', 'utf8');
      const cierre = Buffer.from('","estacion":"M\xc1LAGA/AEROPUERTO"}', 'latin1');
      const mixedBuffer = Buffer.concat([origenLatin, nombreUtf8, cierre]);

      const decoded = decodeAemetBuffer(
        mixedBuffer,
        'text/plain;charset=ISO-8859-15',
      );
      expect(decoded).toContain('Agencia Estatal de Meteorología');
      expect(decoded).toContain('Gobierno de España');
      expect(decoded).toContain('© AEMET');
      expect(decoded).toContain('"nombre":"Málaga"');
      expect(decoded).toContain('"estacion":"MÁLAGA/AEROPUERTO"');
    });
  });

  describe('fetchDataset', () => {
    it('lanza AemetConfigurationError si falta AEMET_API_KEY o esta vacia', async () => {
      const client = new AemetClientService(
        createMockConfig({ AEMET_API_KEY: '   ' }),
      );
      const fetchBuffer =
        vi.fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>();
      const http: HttpFetcher = { fetchBuffer };

      await expect(client.fetchDataset(http, metadataUrl)).rejects.toThrow(
        AemetConfigurationError,
      );
      expect(fetchBuffer).not.toHaveBeenCalled();
    });

    it('ejecuta el flujo en dos pasos enviando api_key en el paso 1 y descargando datos en el paso 2', async () => {
      const client = new AemetClientService(
        createMockConfig({ AEMET_API_KEY: 'clave-aemet-prueba' }),
      );
      const payload = Buffer.from('[{"idema":"6155A"}]', 'utf8');
      const lastModified = new Date('2026-12-06T09:05:00.000Z');

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce(
          buildFetchResult(
            JSON.stringify({
              descripcion: 'exito',
              estado: 200,
              datos: datosUrl,
              metadatos: 'https://opendata.aemet.es/opendata/sh/meta',
            }),
          ),
        )
        .mockResolvedValueOnce(
          buildFetchResult(payload, {
            contentType: 'text/plain; charset=ISO-8859-15',
            lastModified,
          }),
        );

      const result = await client.fetchDataset({ fetchBuffer }, metadataUrl);

      expect(fetchBuffer).toHaveBeenCalledTimes(2);
      expect(fetchBuffer).toHaveBeenNthCalledWith(1, {
        url: metadataUrl,
        headers: {
          api_key: 'clave-aemet-prueba',
          Accept: 'application/json',
        },
      });
      expect(fetchBuffer).toHaveBeenNthCalledWith(2, {
        url: datosUrl,
      });

      expect(result).toEqual({
        buffer: payload,
        contentType: 'text/plain; charset=ISO-8859-15',
        httpStatus: 200,
        attempts: 2,
        datosUrl,
        lastModified,
      });
    });

    it('lanza AemetApiError cuando el sobre devuelve estado 401', async () => {
      const client = new AemetClientService(
        createMockConfig({ AEMET_API_KEY: 'clave-invalida' }),
      );
      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce(
          buildFetchResult(
            JSON.stringify({
              descripcion: 'API key invalido',
              estado: 401,
            }),
          ),
        );

      await expect(
        client.fetchDataset({ fetchBuffer }, metadataUrl),
      ).rejects.toMatchObject({
        name: 'AemetApiError',
        estado: 401,
        descripcion: 'API key invalido',
        url: metadataUrl,
      });
      expect(fetchBuffer).toHaveBeenCalledTimes(1);
    });

    it('lanza AemetApiError cuando el sobre devuelve estado 404', async () => {
      const client = new AemetClientService(
        createMockConfig({ AEMET_API_KEY: 'clave-valida' }),
      );
      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce(
          buildFetchResult(
            JSON.stringify({
              descripcion: 'No hay datos que satisfagan esos criterios',
              estado: 404,
            }),
          ),
        );

      await expect(
        client.fetchDataset({ fetchBuffer }, metadataUrl),
      ).rejects.toMatchObject({
        name: 'AemetApiError',
        estado: 404,
        url: metadataUrl,
      });
    });

    it('lanza AemetApiError si estado es 200 pero falta el campo datos', async () => {
      const client = new AemetClientService(
        createMockConfig({ AEMET_API_KEY: 'clave-valida' }),
      );
      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce(
          buildFetchResult(
            JSON.stringify({
              descripcion: 'exito',
              estado: 200,
            }),
          ),
        );

      await expect(
        client.fetchDataset({ fetchBuffer }, metadataUrl),
      ).rejects.toBeInstanceOf(AemetApiError);
    });

    it('reintenta el paso 1 con backoff exponencial ante estado 429 y completa la descarga', async () => {
      const client = new AemetClientService(
        createMockConfig({ AEMET_API_KEY: 'clave-valida' }),
      );
      const delays: number[] = [];
      const sleep = vi.fn(async (ms: number): Promise<void> => {
        delays.push(ms);
      });

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValueOnce(
          buildFetchResult(
            JSON.stringify({ descripcion: 'Limite superado', estado: 429 }),
          ),
        )
        .mockResolvedValueOnce(
          buildFetchResult(
            JSON.stringify({ descripcion: 'Limite superado', estado: 429 }),
          ),
        )
        .mockResolvedValueOnce(
          buildFetchResult(
            JSON.stringify({
              descripcion: 'exito',
              estado: 200,
              datos: datosUrl,
            }),
          ),
        )
        .mockResolvedValueOnce(buildFetchResult('[]'));

      const result = await client.fetchDataset({ fetchBuffer }, metadataUrl, {
        baseDelayMs: 10,
        sleep,
      });

      expect(delays).toEqual([10, 20]);
      expect(fetchBuffer).toHaveBeenCalledTimes(4);
      expect(result.attempts).toBe(4);
      expect(result.datosUrl).toBe(datosUrl);
    });

    it('lanza AemetApiError con estado 429 tras agotar los 3 reintentos', async () => {
      const client = new AemetClientService(
        createMockConfig({ AEMET_API_KEY: 'clave-valida' }),
      );
      const delays: number[] = [];
      const sleep = vi.fn(async (ms: number): Promise<void> => {
        delays.push(ms);
      });

      const fetchBuffer = vi
        .fn<(options: HttpFetchOptions) => Promise<HttpFetchResult>>()
        .mockResolvedValue(
          buildFetchResult(
            JSON.stringify({ descripcion: 'Too many requests', estado: 429 }),
          ),
        );

      await expect(
        client.fetchDataset({ fetchBuffer }, metadataUrl, {
          baseDelayMs: 5,
          sleep,
        }),
      ).rejects.toBeInstanceOf(AemetApiError);

      expect(delays).toEqual([5, 10, 20]);
      expect(fetchBuffer).toHaveBeenCalledTimes(4);
    });
  });
});
