import { detectXmlServiceException } from '../../contracts/index.js';

export interface NormalizedPopulationStat {
  readonly neighbourhoodCode: string;
  readonly year: number;
  readonly totalPopulation: number;
  readonly menPopulation: number | null;
  readonly womenPopulation: number | null;
}

export interface PopulationNormalizationResult {
  readonly year: number;
  readonly items: readonly NormalizedPopulationStat[];
  readonly recordsRead: number;
  readonly dataAsOf: Date;
}

export interface NormalizePopulationOptions {
  readonly datasetUrl: string;
  readonly lastModified?: Date | null;
}

interface MutableAggregate {
  totalPopulation: number;
  menPopulation: number;
  womenPopulation: number;
  hasMen: boolean;
  hasWomen: boolean;
}

const DEFAULT_POPULATION_YEAR = 2021;

const BARRIO_HEADERS = new Set([
  'BARRIO',
  'NUMBARRIO',
  'COD_BARRIO',
  'CODIGO_BARRIO',
  'ID_BARRIO',
]);

const SEXO_HEADERS = new Set(['SEXO', 'GENERO']);

const TOTAL_HEADERS = new Set([
  'TOTAL',
  'POBLACION',
  'TOTAL_POBLACION',
  'HABITANTES',
  'TOTAL_HABITANTES',
]);

const MEN_HEADERS = new Set([
  'HOMBRES',
  'VARONES',
  'POBLACION_HOMBRES',
  'MEN',
]);

const WOMEN_HEADERS = new Set([
  'MUJERES',
  'POBLACION_MUJERES',
  'WOMEN',
]);

const MEN_SEX_CODES = new Set(['1', 'HOMBRE', 'HOMBRES', 'VARON', 'VARONES']);
const WOMEN_SEX_CODES = new Set(['6', 'MUJER', 'MUJERES']);

function isValidDate(value: Date | null | undefined): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/**
 * Extrae el ano del padron a partir de la URL (`/padron/YYYY/`),
 * o de la cabecera `Last-Modified`, con valor por defecto 2021.
 */
export function extractPopulationYear(
  datasetUrl: string,
  lastModified?: Date | null,
): number {
  const urlMatch = datasetUrl.match(/\/padron\/(\d{4})(?:\/|$)/i);
  if (urlMatch?.[1] !== undefined) {
    const parsedYear = Number(urlMatch[1]);
    if (Number.isInteger(parsedYear) && parsedYear >= 1900 && parsedYear <= 2100) {
      return parsedYear;
    }
  }

  if (isValidDate(lastModified)) {
    return lastModified.getUTCFullYear();
  }

  return DEFAULT_POPULATION_YEAR;
}

function normalizeHeaderName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

function normalizeBarrioCode(raw: string | undefined): string | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (/^\d+$/.test(trimmed)) {
    return trimmed.replace(/^0+(?=\d)/, '');
  }
  return trimmed;
}

function parseNonNegativeInt(raw: string | undefined): number | null {
  if (raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function detectDelimiter(headerLine: string): ',' | ';' {
  let commas = 0;
  let semicolons = 0;
  let inQuotes = false;

  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') {
        commas += 1;
      } else if (ch === ';') {
        semicolons += 1;
      }
    }
  }

  return semicolons > commas ? ';' : ',';
}

function parseCsvRecord(record: string, delimiter: ',' | ';'): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  let atFieldStart = true;

  for (let i = 0; i < record.length; i += 1) {
    const ch = record[i];

    if (inQuotes) {
      if (ch === '"') {
        if (record[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }

    if (atFieldStart && ch === '"') {
      inQuotes = true;
      atFieldStart = false;
      continue;
    }

    if (ch === delimiter) {
      fields.push(current);
      current = '';
      atFieldStart = true;
      continue;
    }

    current += ch;
    atFieldStart = false;
  }

  fields.push(current);
  return fields;
}

function countQuotes(line: string): number {
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '"') {
      count += 1;
    }
  }
  return count;
}

function* iteratePhysicalLines(
  buffer: Buffer,
  startOffset: number,
): Generator<string> {
  let offset = startOffset;
  const length = buffer.length;

  while (offset < length) {
    const nlIndex = buffer.indexOf(0x0a, offset);
    if (nlIndex === -1) {
      let end = length;
      if (end > offset && buffer[end - 1] === 0x0d) {
        end -= 1;
      }
      yield buffer.toString('utf8', offset, end);
      break;
    }

    let end = nlIndex;
    if (end > offset && buffer[end - 1] === 0x0d) {
      end -= 1;
    }
    yield buffer.toString('utf8', offset, end);
    offset = nlIndex + 1;
  }
}

function* iterateLogicalCsvRecords(
  buffer: Buffer,
  startOffset: number,
): Generator<string> {
  let pending: string | null = null;
  let quoteParity = 0;

  for (const line of iteratePhysicalLines(buffer, startOffset)) {
    if (pending === null) {
      if (line.trim().length === 0) {
        continue;
      }
      const quotes = countQuotes(line);
      if (quotes % 2 === 0) {
        yield line;
      } else {
        pending = line;
        quoteParity = quotes % 2;
      }
    } else {
      pending = `${pending}\n${line}`;
      quoteParity = (quoteParity + countQuotes(line)) % 2;
      if (quoteParity === 0) {
        yield pending;
        pending = null;
      }
    }
  }

  if (pending !== null) {
    throw new Error('CSV del padron malformado: comillas sin cerrar.');
  }
}

function findColumnIndex(
  headers: readonly string[],
  candidates: ReadonlySet<string>,
): number {
  for (let i = 0; i < headers.length; i += 1) {
    const header = headers[i];
    if (header !== undefined && candidates.has(header)) {
      return i;
    }
  }
  return -1;
}

/**
 * Parsea el CSV del padron municipal de Malaga linea a linea sin retener filas
 * de microdatos en memoria, agregando estrictamente por codigo de barrio.
 * Soporta tanto microdatos por habitante (`BARRIO` + `SEXO` 1/6) como ficheros
 * preagregados (`BARRIO` + `TOTAL`/`HOMBRES`/`MUJERES`).
 */
export function normalizeMalagaPopulationCsv(
  buffer: Buffer,
  options: NormalizePopulationOptions,
): PopulationNormalizationResult {
  const xmlError = detectXmlServiceException(buffer);
  if (xmlError !== null) {
    throw new Error(xmlError);
  }

  const startOffset =
    buffer.length >= 3 &&
    buffer[0] === 0xef &&
    buffer[1] === 0xbb &&
    buffer[2] === 0xbf
      ? 3
      : 0;

  const headPreview = buffer
    .subarray(startOffset, Math.min(buffer.length, startOffset + 512))
    .toString('utf8')
    .trimStart();

  if (headPreview.length === 0) {
    throw new Error('El archivo CSV del padron esta vacio.');
  }

  if (headPreview.startsWith('<')) {
    throw new Error(
      'El archivo del padron contiene una respuesta XML o HTML en lugar de un CSV valido.',
    );
  }

  const year = extractPopulationYear(options.datasetUrl, options.lastModified);
  const dataAsOf = isValidDate(options.lastModified)
    ? options.lastModified
    : new Date(Date.UTC(year, 0, 1));

  const recordIterator = iterateLogicalCsvRecords(buffer, startOffset);
  const headerStep = recordIterator.next();
  if (headerStep.done) {
    throw new Error('El archivo CSV del padron no contiene cabecera.');
  }

  const headerLine = headerStep.value;
  const delimiter = detectDelimiter(headerLine);
  const headers = parseCsvRecord(headerLine, delimiter).map(normalizeHeaderName);

  const barrioIdx = findColumnIndex(headers, BARRIO_HEADERS);
  if (barrioIdx === -1) {
    throw new Error(
      'El CSV del padron no contiene la columna requerida BARRIO.',
    );
  }

  const totalIdx = findColumnIndex(headers, TOTAL_HEADERS);
  const menIdx = findColumnIndex(headers, MEN_HEADERS);
  const womenIdx = findColumnIndex(headers, WOMEN_HEADERS);
  const sexoIdx = findColumnIndex(headers, SEXO_HEADERS);

  const isPreAggregated =
    totalIdx !== -1 || (menIdx !== -1 && womenIdx !== -1);

  const aggregates = new Map<string, MutableAggregate>();
  let recordsRead = 0;

  for (const record of recordIterator) {
    recordsRead += 1;
    const fields = parseCsvRecord(record, delimiter);
    const neighbourhoodCode = normalizeBarrioCode(fields[barrioIdx]);
    if (neighbourhoodCode === null) {
      continue;
    }

    if (isPreAggregated) {
      const men = menIdx !== -1 ? parseNonNegativeInt(fields[menIdx]) : null;
      const women =
        womenIdx !== -1 ? parseNonNegativeInt(fields[womenIdx]) : null;
      let total =
        totalIdx !== -1 ? parseNonNegativeInt(fields[totalIdx]) : null;

      if (total === null && men !== null && women !== null) {
        total = men + women;
      }
      if (total === null) {
        continue;
      }

      let current = aggregates.get(neighbourhoodCode);
      if (current === undefined) {
        current = {
          totalPopulation: 0,
          menPopulation: 0,
          womenPopulation: 0,
          hasMen: false,
          hasWomen: false,
        };
        aggregates.set(neighbourhoodCode, current);
      }

      current.totalPopulation += total;
      if (men !== null) {
        current.menPopulation += men;
        current.hasMen = true;
      }
      if (women !== null) {
        current.womenPopulation += women;
        current.hasWomen = true;
      }
    } else {
      let current = aggregates.get(neighbourhoodCode);
      if (current === undefined) {
        current = {
          totalPopulation: 0,
          menPopulation: 0,
          womenPopulation: 0,
          hasMen: sexoIdx !== -1,
          hasWomen: sexoIdx !== -1,
        };
        aggregates.set(neighbourhoodCode, current);
      }

      current.totalPopulation += 1;
      if (sexoIdx !== -1) {
        const rawSex = fields[sexoIdx]?.trim().toUpperCase() ?? '';
        if (MEN_SEX_CODES.has(rawSex)) {
          current.menPopulation += 1;
        } else if (WOMEN_SEX_CODES.has(rawSex)) {
          current.womenPopulation += 1;
        }
      }
    }
  }

  if (aggregates.size === 0) {
    throw new Error(
      'El CSV del padron no produjo ningun barrio valido tras la agregacion.',
    );
  }

  const items: NormalizedPopulationStat[] = [];
  for (const [neighbourhoodCode, stats] of aggregates.entries()) {
    items.push({
      neighbourhoodCode,
      year,
      totalPopulation: stats.totalPopulation,
      menPopulation: stats.hasMen ? stats.menPopulation : null,
      womenPopulation: stats.hasWomen ? stats.womenPopulation : null,
    });
  }

  items.sort((a, b) =>
    a.neighbourhoodCode.localeCompare(b.neighbourhoodCode, 'es', {
      numeric: true,
    }),
  );

  return {
    year,
    items,
    recordsRead,
    dataAsOf,
  };
}
