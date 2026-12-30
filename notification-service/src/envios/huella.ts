import { createHash } from 'node:crypto';

/** Permite reconocer un móvil sin guardar su token. */
export function calcularHuella(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
