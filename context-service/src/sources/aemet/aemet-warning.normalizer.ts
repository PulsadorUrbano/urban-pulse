import { XMLParser } from 'fast-xml-parser';
import {
  normalizeToMultiPolygon2D,
  parseSpanishLocalDateTimeToUtc,
  type GeoJsonMultiPolygon2D,
  type Position2D,
} from '../../contracts/index.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { decodeAemetBuffer } from './aemet-client.service.js';
import {
  extractTarFiles,
  extractTarGzFiles,
  isGzipBuffer,
  isTarBuffer,
} from './aemet-tar.utils.js';

const MALAGA_AREA_NAME_REGEX =
  /m[aá]laga|sol y guadalhorce|axarqu[ií]a|ronda|antequera/i;

const CAP_XML_PARSER = new XMLParser({
  ignoreAttributes: true,
  trimValues: true,
  parseTagValue: false,
  removeNSPrefix: true,
});

export type CapMsgType = 'Alert' | 'Update' | 'Cancel' | 'Ack' | 'Error';

export interface NormalizedWeatherWarning {
  readonly capIdentifier: string;
  readonly areaCode: string;
  readonly areaName: string | null;
  readonly event: string;
  readonly severity: string;
  readonly urgency: string | null;
  readonly certainty: string | null;
  readonly level: string | null;
  readonly headline: string | null;
  readonly description: string | null;
  readonly msgType: 'Alert' | 'Update' | 'Cancel';
  readonly references: readonly string[];
  readonly sentAt: Date;
  readonly effectiveAt: Date | null;
  readonly onsetAt: Date | null;
  readonly expiresAt: Date;
  readonly geom: GeoJsonMultiPolygon2D | null;
  readonly rawPayload: Prisma.InputJsonObject;
}

export interface NormalizedWeatherWarningTransition {
  readonly capIdentifier: string;
  readonly msgType: 'Update' | 'Cancel';
  readonly sentAt: Date;
  readonly referencedIdentifiers: readonly string[];
}

export interface ParsedAemetWarningsBatch {
  readonly warnings: readonly NormalizedWeatherWarning[];
  readonly transitions: readonly NormalizedWeatherWarningTransition[];
  readonly latestSentAt: Date | null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toArray(value: unknown): readonly unknown[] {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function readOptionalString(value: unknown): string | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function normalizeCapMsgType(value: string | null): CapMsgType | null {
  if (value === null) {
    return 'Alert';
  }
  switch (value.toLowerCase()) {
    case 'alert':
      return 'Alert';
    case 'update':
      return 'Update';
    case 'cancel':
      return 'Cancel';
    case 'ack':
      return 'Ack';
    case 'error':
      return 'Error';
    default:
      return null;
  }
}

/**
 * Extrae los identificadores CAP referenciados desde `<references>` (triplas `sender,identifier,sent`).
 */
export function parseCapReferences(
  rawReferences: unknown,
  selfIdentifier?: string,
): readonly string[] {
  const identifiers = new Set<string>();

  for (const entry of toArray(rawReferences)) {
    const text = readOptionalString(entry);
    if (text === null) {
      continue;
    }

    for (const token of text.split(/\s+/)) {
      const cleaned = token.trim();
      if (cleaned.length === 0) {
        continue;
      }

      const parts = cleaned.split(',');
      const candidate =
        parts.length >= 2 ? (parts[1]?.trim() ?? '') : (parts[0]?.trim() ?? '');

      if (candidate.length > 0 && candidate !== selfIdentifier) {
        identifiers.add(candidate);
      }
    }
  }

  return [...identifiers];
}

function isSpanishLanguage(language: string | null): boolean {
  if (language === null) {
    return true;
  }
  const normalized = language.toLowerCase();
  return normalized === 'es' || normalized.startsWith('es-');
}

function extractLevelFromParameters(
  parameters: unknown,
  severity: string,
): string | null {
  for (const entry of toArray(parameters)) {
    if (!isPlainRecord(entry)) {
      continue;
    }
    const valueName = readOptionalString(entry['valueName']);
    const value = readOptionalString(entry['value']);
    if (
      valueName !== null &&
      value !== null &&
      /aemet-meteoalerta\s+nivel/i.test(valueName)
    ) {
      return value.toLowerCase();
    }
  }

  switch (severity.toLowerCase()) {
    case 'extreme':
      return 'rojo';
    case 'severe':
      return 'naranja';
    case 'moderate':
      return 'amarillo';
    case 'minor':
      return 'verde';
    default:
      return null;
  }
}

function extractAreaCode(area: Record<string, unknown>): string | null {
  let fallbackCode: string | null = null;

  for (const entry of toArray(area['geocode'])) {
    if (!isPlainRecord(entry)) {
      continue;
    }
    const valueName = readOptionalString(entry['valueName']);
    const value = readOptionalString(entry['value']);
    if (value === null) {
      continue;
    }
    if (valueName !== null && /aemet-meteoalerta\s+zona/i.test(valueName)) {
      return value;
    }
    if (fallbackCode === null || value.startsWith('6129')) {
      fallbackCode = value;
    }
  }

  return fallbackCode;
}

function buildFallbackAreaCode(areaName: string): string {
  return areaName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Convierte una cadena CAP `<polygon>` ("lat,lon lat,lon ...") en un anillo GeoJSON `[lon, lat]`.
 */
export function parseCapPolygonRing(rawPolygon: string): Position2D[] | null {
  const tokens = rawPolygon.trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 3) {
    return null;
  }

  const ring: Position2D[] = [];
  for (const token of tokens) {
    const parts = token.split(',');
    if (parts.length !== 2) {
      return null;
    }
    const lat = Number(parts[0]);
    const lon = Number(parts[1]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      return null;
    }
    ring.push([lon, lat]);
  }

  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }

  return ring.length >= 4 ? ring : null;
}

/**
 * Convierte los elementos `<polygon>` de un `<area>` CAP 1.2 en un `MultiPolygon` GeoJSON 2D.
 */
export function parseCapPolygonsToMultiPolygon(
  rawPolygons: unknown,
): GeoJsonMultiPolygon2D | null {
  const rings: Position2D[][] = [];

  for (const entry of toArray(rawPolygons)) {
    const text = readOptionalString(entry);
    if (text === null) {
      continue;
    }
    const ring = parseCapPolygonRing(text);
    if (ring !== null) {
      rings.push(ring);
    }
  }

  if (rings.length === 0) {
    return null;
  }

  return normalizeToMultiPolygon2D({
    type: 'MultiPolygon',
    coordinates: rings.map((ring) => [ring]),
  });
}

function isMalagaArea(
  areaCode: string | null,
  areaName: string | null,
): boolean {
  if (areaCode !== null && areaCode.startsWith('6129')) {
    return true;
  }
  if (areaName !== null && MALAGA_AREA_NAME_REGEX.test(areaName)) {
    return true;
  }
  return false;
}

/**
 * Parsea un documento XML CAP 1.2 de AEMET devolviendo tanto los avisos de Malaga
 * como las transiciones de ciclo de vida (`Update` / `Cancel`) con sus referencias.
 */
export function parseAemetCapXmlBatch(
  xmlText: string,
): ParsedAemetWarningsBatch {
  const trimmed = xmlText.trim();
  if (trimmed.length === 0) {
    return { warnings: [], transitions: [], latestSentAt: null };
  }

  const parsed: unknown = CAP_XML_PARSER.parse(trimmed);
  if (!isPlainRecord(parsed) || !isPlainRecord(parsed['alert'])) {
    return { warnings: [], transitions: [], latestSentAt: null };
  }

  const alert = parsed['alert'];
  const capIdentifier = readOptionalString(alert['identifier']);
  const sentAt = parseSpanishLocalDateTimeToUtc(
    readOptionalString(alert['sent']),
  );
  if (capIdentifier === null || sentAt === null) {
    return { warnings: [], transitions: [], latestSentAt: null };
  }

  const status = readOptionalString(alert['status']);
  if (status !== null && status.toLowerCase() !== 'actual') {
    return { warnings: [], transitions: [], latestSentAt: null };
  }

  const msgType = normalizeCapMsgType(readOptionalString(alert['msgType']));
  if (msgType === null || msgType === 'Ack' || msgType === 'Error') {
    return { warnings: [], transitions: [], latestSentAt: null };
  }

  const references = parseCapReferences(alert['references'], capIdentifier);
  const transitions: NormalizedWeatherWarningTransition[] = [];
  if (
    (msgType === 'Update' || msgType === 'Cancel') &&
    references.length > 0
  ) {
    transitions.push({
      capIdentifier,
      msgType,
      sentAt,
      referencedIdentifiers: references,
    });
  }

  const warnings: NormalizedWeatherWarning[] = [];

  for (const infoEntry of toArray(alert['info'])) {
    if (!isPlainRecord(infoEntry)) {
      continue;
    }

    const language = readOptionalString(infoEntry['language']);
    if (!isSpanishLanguage(language)) {
      continue;
    }

    const rawEvent = readOptionalString(infoEntry['event']);
    const rawSeverity = readOptionalString(infoEntry['severity']);
    const rawExpiresAt = parseSpanishLocalDateTimeToUtc(
      readOptionalString(infoEntry['expires']),
    );

    const event =
      rawEvent ?? (msgType === 'Cancel' ? 'Cancelacion de aviso' : null);
    const severity =
      rawSeverity ?? (msgType === 'Cancel' ? 'Unknown' : null);
    const expiresAt = rawExpiresAt ?? (msgType === 'Cancel' ? sentAt : null);

    if (event === null || severity === null || expiresAt === null) {
      continue;
    }

    const urgency = readOptionalString(infoEntry['urgency']);
    const certainty = readOptionalString(infoEntry['certainty']);
    const level = extractLevelFromParameters(infoEntry['parameter'], severity);
    const headline = readOptionalString(infoEntry['headline']);
    const description = readOptionalString(infoEntry['description']);
    const effectiveAt = parseSpanishLocalDateTimeToUtc(
      readOptionalString(infoEntry['effective']),
    );
    const onsetAt = parseSpanishLocalDateTimeToUtc(
      readOptionalString(infoEntry['onset']),
    );

    for (const areaEntry of toArray(infoEntry['area'])) {
      if (!isPlainRecord(areaEntry)) {
        continue;
      }

      const areaName = readOptionalString(areaEntry['areaDesc']);
      const extractedCode = extractAreaCode(areaEntry);
      if (!isMalagaArea(extractedCode, areaName)) {
        continue;
      }

      const areaCode =
        extractedCode ??
        (areaName !== null ? buildFallbackAreaCode(areaName) : 'malaga');
      const geom = parseCapPolygonsToMultiPolygon(areaEntry['polygon']);

      const rawPayload: Prisma.InputJsonObject = {
        identifier: capIdentifier,
        status,
        msgType,
        references: [...references],
        language,
        event,
        severity,
        urgency,
        certainty,
        level,
        areaCode,
        areaName,
        headline,
        description,
      };

      warnings.push({
        capIdentifier,
        areaCode,
        areaName,
        event,
        severity,
        urgency,
        certainty,
        level,
        headline,
        description,
        msgType,
        references,
        sentAt,
        effectiveAt,
        onsetAt,
        expiresAt,
        geom,
        rawPayload,
      });
    }
  }

  const latestSentAt =
    warnings.length > 0 || transitions.length > 0 ? sentAt : null;

  return {
    warnings,
    transitions,
    latestSentAt,
  };
}

/**
 * Parsea un documento XML CAP 1.2 de AEMET y devuelve los avisos filtrados a espanol y zonas de Malaga.
 */
export function parseAemetCapXml(
  xmlText: string,
): readonly NormalizedWeatherWarning[] {
  return parseAemetCapXmlBatch(xmlText).warnings;
}

/**
 * Extrae y normaliza los avisos CAP 1.2 y sus transiciones (`Update` / `Cancel`)
 * desde un `.tar.gz` de AEMET o directamente desde un buffer XML plano.
 */
export function parseAemetWarningBatchFromBuffer(
  buffer: Buffer,
  contentType: string | null,
): ParsedAemetWarningsBatch {
  const deduplicatedWarnings = new Map<string, NormalizedWeatherWarning>();
  const deduplicatedTransitions = new Map<
    string,
    NormalizedWeatherWarningTransition
  >();
  let latestSentAt: Date | null = null;

  const collect = (xmlText: string): void => {
    const batch = parseAemetCapXmlBatch(xmlText);
    for (const warning of batch.warnings) {
      deduplicatedWarnings.set(
        `${warning.capIdentifier}::${warning.areaCode}`,
        warning,
      );
    }
    for (const transition of batch.transitions) {
      const existing = deduplicatedTransitions.get(transition.capIdentifier);
      if (existing) {
        const mergedRefs = Array.from(
          new Set([
            ...existing.referencedIdentifiers,
            ...transition.referencedIdentifiers,
          ]),
        );
        deduplicatedTransitions.set(transition.capIdentifier, {
          ...transition,
          referencedIdentifiers: mergedRefs,
        });
      } else {
        deduplicatedTransitions.set(transition.capIdentifier, transition);
      }
    }
    if (
      batch.latestSentAt !== null &&
      (latestSentAt === null ||
        batch.latestSentAt.getTime() > latestSentAt.getTime())
    ) {
      latestSentAt = batch.latestSentAt;
    }
  };

  if (isGzipBuffer(buffer) || isTarBuffer(buffer)) {
    const files = isGzipBuffer(buffer)
      ? extractTarGzFiles(buffer)
      : extractTarFiles(buffer);
    for (const file of files) {
      const text = decodeAemetBuffer(file.content, null);
      const isXmlCandidate =
        file.name.toLowerCase().endsWith('.xml') ||
        text.trimStart().startsWith('<');
      if (isXmlCandidate) {
        collect(text);
      }
    }
  } else {
    const xmlText = decodeAemetBuffer(buffer, contentType);
    collect(xmlText);
  }

  const warnings = [...deduplicatedWarnings.values()].sort((a, b) => {
    const sentDiff = a.sentAt.getTime() - b.sentAt.getTime();
    if (sentDiff !== 0) {
      return sentDiff;
    }
    const idDiff = a.capIdentifier.localeCompare(b.capIdentifier);
    if (idDiff !== 0) {
      return idDiff;
    }
    return a.areaCode.localeCompare(b.areaCode);
  });

  const transitions = [...deduplicatedTransitions.values()].sort((a, b) => {
    const sentDiff = a.sentAt.getTime() - b.sentAt.getTime();
    if (sentDiff !== 0) {
      return sentDiff;
    }
    return a.capIdentifier.localeCompare(b.capIdentifier);
  });

  return {
    warnings,
    transitions,
    latestSentAt,
  };
}

/**
 * Extrae y normaliza los avisos CAP 1.2 para Malaga desde un `.tar.gz` de AEMET
 * o directamente desde un buffer XML plano.
 */
export function parseAemetWarningsFromBuffer(
  buffer: Buffer,
  contentType: string | null,
): readonly NormalizedWeatherWarning[] {
  return parseAemetWarningBatchFromBuffer(buffer, contentType).warnings;
}
