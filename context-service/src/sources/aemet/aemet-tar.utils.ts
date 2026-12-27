import { gunzipSync } from 'node:zlib';

const TAR_BLOCK_SIZE = 512;

export interface ExtractedTarFile {
  readonly name: string;
  readonly content: Buffer;
}

/**
 * Comprueba si el buffer comienza por la firma magica GZIP (`0x1f 0x8b`).
 */
export function isGzipBuffer(buffer: Buffer): boolean {
  return buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
}

/**
 * Comprueba si el buffer corresponde a un archivo TAR POSIX/USTAR sin comprimir
 * (`ustar` en los bytes 257..261 de la cabecera).
 */
export function isTarBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= TAR_BLOCK_SIZE &&
    buffer.subarray(257, 262).toString('ascii') === 'ustar'
  );
}

function isZeroBlock(buffer: Buffer, offset: number): boolean {
  const end = offset + TAR_BLOCK_SIZE;
  for (let i = offset; i < end; i += 1) {
    if (buffer[i] !== 0) {
      return false;
    }
  }
  return true;
}

function readNullTerminatedString(
  buffer: Buffer,
  start: number,
  length: number,
): string {
  let end = start;
  const maxEnd = Math.min(start + length, buffer.length);
  while (end < maxEnd && buffer[end] !== 0) {
    end += 1;
  }
  return buffer.subarray(start, end).toString('utf8');
}

function parseTarSize(buffer: Buffer, offset: number): number {
  const field = buffer.subarray(offset + 124, offset + 136);

  // Extension GNU base-256 (bit alto activo en el primer byte)
  if ((field[0] & 0x80) !== 0) {
    let value = 0;
    for (let i = 1; i < field.length; i += 1) {
      value = value * 256 + field[i];
    }
    return value;
  }

  const raw = readNullTerminatedString(buffer, offset + 124, 12).trim();
  if (raw.length === 0) {
    return 0;
  }
  if (!/^[0-7]+$/.test(raw)) {
    throw new Error(
      `Tamano de entrada TAR invalido en cabecera POSIX/USTAR: "${raw}".`,
    );
  }
  return Number.parseInt(raw, 8);
}

/**
 * Extrae los ficheros regulares de un archivo TAR POSIX/USTAR sin comprimir.
 */
export function extractTarFiles(
  tarBuffer: Buffer,
): readonly ExtractedTarFile[] {
  const files: ExtractedTarFile[] = [];
  let offset = 0;
  let pendingLongName: string | null = null;

  while (offset + TAR_BLOCK_SIZE <= tarBuffer.length) {
    if (isZeroBlock(tarBuffer, offset)) {
      break;
    }

    const rawName = readNullTerminatedString(tarBuffer, offset, 100);
    const size = parseTarSize(tarBuffer, offset);
    const typeFlagByte = tarBuffer[offset + 156];
    const typeFlag =
      typeFlagByte === 0 ? '0' : String.fromCharCode(typeFlagByte);

    const magic = readNullTerminatedString(tarBuffer, offset + 257, 6);
    const prefix = magic.startsWith('ustar')
      ? readNullTerminatedString(tarBuffer, offset + 345, 155)
      : '';

    const dataStart = offset + TAR_BLOCK_SIZE;
    const dataEnd = dataStart + size;
    if (dataEnd > tarBuffer.length) {
      throw new Error(
        `Archivo TAR truncado al leer la entrada "${rawName}" (requiere ${String(size)} bytes).`,
      );
    }

    const paddedSize = Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
    const nextOffset = dataStart + paddedSize;

    // Nombre extendido GNU LongLink ('L') para la siguiente entrada
    if (typeFlag === 'L') {
      pendingLongName = readNullTerminatedString(tarBuffer, dataStart, size);
      offset = nextOffset;
      continue;
    }

    const fullName =
      pendingLongName ?? (prefix.length > 0 ? `${prefix}/${rawName}` : rawName);
    pendingLongName = null;

    // Solo ficheros regulares ('0' o '\0'); se omiten directorios ('5') y metadatos PAX ('x'/'g')
    const isRegularFile = typeFlag === '0' && !fullName.endsWith('/');
    if (isRegularFile && fullName.length > 0) {
      files.push({
        name: fullName,
        content: Buffer.from(tarBuffer.subarray(dataStart, dataEnd)),
      });
    }

    offset = nextOffset;
  }

  return files;
}

/**
 * Descomprime un buffer `.tar.gz` y devuelve todos los ficheros regulares contenidos.
 */
export function extractTarGzFiles(buffer: Buffer): readonly ExtractedTarFile[] {
  const tarBuffer = gunzipSync(buffer);
  return extractTarFiles(tarBuffer);
}
