import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HttpFetcher } from '../../contracts/index.js';

const DEFAULT_MAX_RATE_LIMIT_RETRIES = 3;
const DEFAULT_BASE_DELAY_MS = 1000;

const LATIN_CHARSET_REGEX =
  /charset\s*=\s*["']?(?:iso-8859-15|iso-8859-1|latin1|windows-1252)/i;

/**
 * Error lanzado cuando falta la configuracion obligatoria de AEMET OpenData (AEMET_API_KEY).
 */
export class AemetConfigurationError extends Error {
  constructor(
    message = 'Falta la clave AEMET_API_KEY para consultar AEMET OpenData.',
  ) {
    super(message);
    this.name = 'AemetConfigurationError';
  }
}

/**
 * Error de negocio o protocolo devuelto por el sobre JSON de AEMET OpenData.
 */
export class AemetApiError extends Error {
  readonly estado: number | null;
  readonly descripcion: string;
  readonly url: string;
  readonly attempts: number;

  constructor(
    estado: number | null,
    descripcion: string,
    url: string,
    attempts = 1,
  ) {
    const estadoLabel = estado !== null ? String(estado) : 'desconocido';
    super(`Error AEMET OpenData (estado ${estadoLabel}): ${descripcion}`);
    this.name = 'AemetApiError';
    this.estado = estado;
    this.descripcion = descripcion;
    this.url = url;
    this.attempts = attempts;
  }
}

interface AemetEnvelope {
  readonly descripcion?: unknown;
  readonly estado?: unknown;
  readonly datos?: unknown;
  readonly metadatos?: unknown;
}

export interface AemetFetchOptions {
  readonly maxRateLimitRetries?: number;
  readonly baseDelayMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

export interface AemetDownloadResult {
  readonly buffer: Buffer;
  readonly contentType: string | null;
  readonly httpStatus: number;
  readonly attempts: number;
  readonly datosUrl: string;
  readonly lastModified: Date | null;
}

function getUtf8SequenceLength(buffer: Buffer, offset: number): number {
  const b0 = buffer[offset];
  if (b0 >= 0xc2 && b0 <= 0xdf) {
    if (offset + 1 < buffer.length && (buffer[offset + 1] & 0xc0) === 0x80) {
      return 2;
    }
    return 0;
  }
  if (b0 >= 0xe0 && b0 <= 0xef) {
    if (
      offset + 2 < buffer.length &&
      (buffer[offset + 1] & 0xc0) === 0x80 &&
      (buffer[offset + 2] & 0xc0) === 0x80
    ) {
      return 3;
    }
    return 0;
  }
  if (b0 >= 0xf0 && b0 <= 0xf4) {
    if (
      offset + 3 < buffer.length &&
      (buffer[offset + 1] & 0xc0) === 0x80 &&
      (buffer[offset + 2] & 0xc0) === 0x80 &&
      (buffer[offset + 3] & 0xc0) === 0x80
    ) {
      return 4;
    }
    return 0;
  }
  return 0;
}

/**
 * Decodifica buffers de AEMET con codificacion ISO-8859-15 o mixta (por ejemplo,
 * cabecera `origen` en ISO-8859-15 y nombres de municipio en UTF-8 dentro del mismo JSON).
 */
function decodeMixedLatinUtf8(buffer: Buffer): string {
  const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
  const latinDecoder = new TextDecoder('iso-8859-15');
  const parts: string[] = [];
  let asciiStart = 0;
  let i = 0;

  while (i < buffer.length) {
    const byte = buffer[i];
    if (byte < 0x80) {
      i += 1;
      continue;
    }

    if (i > asciiStart) {
      parts.push(buffer.subarray(asciiStart, i).toString('ascii'));
    }

    const utf8Len = getUtf8SequenceLength(buffer, i);
    if (utf8Len > 0) {
      try {
        parts.push(utf8Decoder.decode(buffer.subarray(i, i + utf8Len)));
        i += utf8Len;
        asciiStart = i;
        continue;
      } catch {
        // Secuencia invalida (overlong/surrogate): recaer en ISO-8859-15
      }
    }

    parts.push(latinDecoder.decode(buffer.subarray(i, i + 1)));
    i += 1;
    asciiStart = i;
  }

  if (asciiStart < buffer.length) {
    parts.push(buffer.subarray(asciiStart).toString('ascii'));
  }

  return parts.join('');
}

/**
 * Decodifica un buffer recibido desde AEMET OpenData respetando ISO-8859-15 cuando lo indica
 * la cabecera Content-Type o cuando la decodificacion estricta UTF-8 falla, reparando secuencias
 * UTF-8 embebidas dentro de payloads mixtos de AEMET.
 */
export function decodeAemetBuffer(
  buffer: Buffer,
  contentType: string | null,
): string {
  let decoded: string;
  if (contentType !== null && LATIN_CHARSET_REGEX.test(contentType)) {
    decoded = decodeMixedLatinUtf8(buffer);
  } else {
    try {
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      decoded = decodeMixedLatinUtf8(buffer);
    }
  }

  return decoded.replace(/^\uFEFF/, '');
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseEnvelope(text: string): AemetEnvelope | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return null;
    }
    return parsed as AemetEnvelope;
  } catch {
    return null;
  }
}

/**
 * Cliente para el flujo en dos pasos de AEMET OpenData:
 * 1) Solicitud al endpoint de metadatos con cabecera `api_key` (reintentando `estado: 429`).
 * 2) Descarga del recurso temporal indicado en `datos`.
 */
@Injectable()
export class AemetClientService {
  constructor(private readonly configService: ConfigService) {}

  async fetchDataset(
    http: HttpFetcher,
    metadataUrl: string,
    options?: AemetFetchOptions,
  ): Promise<AemetDownloadResult> {
    const rawApiKey = this.configService.get<string>('AEMET_API_KEY');
    const apiKey = typeof rawApiKey === 'string' ? rawApiKey.trim() : '';
    if (apiKey.length === 0) {
      throw new AemetConfigurationError();
    }

    const maxRateLimitRetries =
      options?.maxRateLimitRetries ?? DEFAULT_MAX_RATE_LIMIT_RETRIES;
    const baseDelayMs = options?.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    const sleep = options?.sleep ?? defaultSleep;

    let totalStep1Attempts = 0;
    let datosUrl: string | null = null;

    for (let retry = 0; retry <= maxRateLimitRetries; retry += 1) {
      const step1Response = await http.fetchBuffer({
        url: metadataUrl,
        headers: {
          api_key: apiKey,
          Accept: 'application/json',
        },
      });
      totalStep1Attempts += step1Response.attempts;

      const envelopeText = decodeAemetBuffer(
        step1Response.buffer,
        step1Response.contentType,
      );
      const envelope = parseEnvelope(envelopeText);
      if (envelope === null) {
        throw new AemetApiError(
          step1Response.status,
          'Respuesta JSON invalida en el sobre de AEMET OpenData.',
          metadataUrl,
          totalStep1Attempts,
        );
      }

      const estado =
        typeof envelope.estado === 'number' && Number.isFinite(envelope.estado)
          ? envelope.estado
          : null;
      const descripcion =
        typeof envelope.descripcion === 'string' &&
        envelope.descripcion.trim().length > 0
          ? envelope.descripcion.trim()
          : 'Error sin descripcion en respuesta de AEMET OpenData.';

      if (estado === 429) {
        if (retry < maxRateLimitRetries) {
          const delayMs = baseDelayMs * 2 ** retry;
          await sleep(delayMs);
          continue;
        }
        throw new AemetApiError(
          429,
          descripcion,
          metadataUrl,
          totalStep1Attempts,
        );
      }

      if (estado === 401 || estado === 404 || estado !== 200) {
        throw new AemetApiError(
          estado,
          descripcion,
          metadataUrl,
          totalStep1Attempts,
        );
      }

      const candidateDatos =
        typeof envelope.datos === 'string' ? envelope.datos.trim() : '';
      if (candidateDatos.length === 0) {
        throw new AemetApiError(
          estado,
          `${descripcion} (ausente la URL temporal de datos)`,
          metadataUrl,
          totalStep1Attempts,
        );
      }

      datosUrl = candidateDatos;
      break;
    }

    if (datosUrl === null) {
      throw new AemetApiError(
        null,
        'No se pudo obtener la URL temporal de datos desde AEMET OpenData.',
        metadataUrl,
        totalStep1Attempts,
      );
    }

    const step2Response = await http.fetchBuffer({
      url: datosUrl,
    });

    return {
      buffer: step2Response.buffer,
      contentType: step2Response.contentType,
      httpStatus: step2Response.status,
      attempts: totalStep1Attempts + step2Response.attempts,
      datosUrl,
      lastModified: step2Response.lastModified,
    };
  }
}
