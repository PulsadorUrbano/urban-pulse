import { BadRequestException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  assert,
  canonicalFilters,
  timestamp,
  uuid,
  type Filters,
} from './validation.js';
const AAD = Buffer.from('urbanpulse/audit/events/v1');
export interface Position {
  occurredAt: string;
  eventId: string;
}
export class AuditCursor {
  constructor(private readonly key: Buffer) {}
  create(position: Position, filters: Filters): string {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce);
    cipher.setAAD(AAD);
    const dataValue = Buffer.concat([
      cipher.update(
        JSON.stringify({ ...position, filtros: canonicalFilters(filters) }),
        'utf8',
      ),
      cipher.final(),
    ]);
    return (
      'v1.' +
      Buffer.concat([nonce, cipher.getAuthTag(), dataValue]).toString(
        'base64url',
      )
    );
  }
  read(cursor: string, filters: Filters): Position {
    try {
      assert(cursor.length <= 4096 && /^v1\.[A-Za-z0-9_-]+$/.test(cursor));
      const dataValue = Buffer.from(cursor.slice(3), 'base64url');
      assert(
        dataValue.toString('base64url') === cursor.slice(3) &&
          dataValue.length > 28,
      );
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.key,
        dataValue.subarray(0, 12),
      );
      decipher.setAAD(AAD);
      decipher.setAuthTag(dataValue.subarray(12, 28));
      const content: unknown = JSON.parse(
        Buffer.concat([
          decipher.update(dataValue.subarray(28)),
          decipher.final(),
        ]).toString('utf8'),
      );
      assert(
        content !== null &&
          typeof content === 'object' &&
          !Array.isArray(content),
      );
      assert(
        Object.keys(content).length === 3 &&
          'occurredAt' in content &&
          timestamp(content.occurredAt) &&
          'eventId' in content &&
          typeof content.eventId === 'string' &&
          'filtros' in content &&
          content.filtros === canonicalFilters(filters),
      );
      return {
        occurredAt: content.occurredAt,
        eventId: uuid(content.eventId, true),
      };
    } catch {
      throw new BadRequestException();
    }
  }
}
