import { BadRequestException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  exigir,
  filtrosCanonicos,
  instante,
  uuid,
  type Filtros,
} from './validacion.js';
const AAD = Buffer.from('urbanpulse/audit/events/v1');
export interface Posicion {
  occurredAt: string;
  eventId: string;
}
export class CursorAuditoria {
  constructor(private readonly clave: Buffer) {}
  crear(posicion: Posicion, filtros: Filtros): string {
    const nonce = randomBytes(12);
    const cifrador = createCipheriv('aes-256-gcm', this.clave, nonce);
    cifrador.setAAD(AAD);
    const datos = Buffer.concat([
      cifrador.update(
        JSON.stringify({ ...posicion, filtros: filtrosCanonicos(filtros) }),
        'utf8',
      ),
      cifrador.final(),
    ]);
    return (
      'v1.' +
      Buffer.concat([nonce, cifrador.getAuthTag(), datos]).toString('base64url')
    );
  }
  leer(cursor: string, filtros: Filtros): Posicion {
    try {
      exigir(cursor.length <= 4096 && /^v1\.[A-Za-z0-9_-]+$/.test(cursor));
      const datos = Buffer.from(cursor.slice(3), 'base64url');
      exigir(
        datos.toString('base64url') === cursor.slice(3) && datos.length > 28,
      );
      const descifrador = createDecipheriv(
        'aes-256-gcm',
        this.clave,
        datos.subarray(0, 12),
      );
      descifrador.setAAD(AAD);
      descifrador.setAuthTag(datos.subarray(12, 28));
      const contenido: unknown = JSON.parse(
        Buffer.concat([
          descifrador.update(datos.subarray(28)),
          descifrador.final(),
        ]).toString('utf8'),
      );
      exigir(
        contenido !== null &&
          typeof contenido === 'object' &&
          !Array.isArray(contenido),
      );
      exigir(
        Object.keys(contenido).length === 3 &&
          'occurredAt' in contenido &&
          instante(contenido.occurredAt) &&
          'eventId' in contenido &&
          typeof contenido.eventId === 'string' &&
          'filtros' in contenido &&
          contenido.filtros === filtrosCanonicos(filtros),
      );
      return {
        occurredAt: contenido.occurredAt,
        eventId: uuid(contenido.eventId, true),
      };
    } catch {
      throw new BadRequestException();
    }
  }
}
