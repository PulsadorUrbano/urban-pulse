import { createHash } from 'node:crypto';
import type { Message, Options } from 'amqplib';
import { canonicalize } from '../services/event-store.service.js';

export const EXCHANGE = 'urbanpulse.audit';
export const EVENTS_QUEUE = 'urbanpulse.audit.events';
export const RETRY_QUEUE = 'urbanpulse.audit.retry';
export const FAILED_QUEUE = 'urbanpulse.audit.failed';
export const RETRY_DELAYS = [1000, 5000, 30000] as const;
export interface Metadata {
  attempt: number;
  replays: number;
  notBefore: number;
}
export class MetadataError extends Error {
  constructor() {
    super('METADATOS_INVALIDOS');
  }
}
export function fingerprint(
  message: Pick<Message, 'content' | 'properties'>,
): string {
  const properties = message.properties;
  const identity = [
    properties.messageId,
    properties.correlationId,
    properties.type,
    properties.contentType,
    properties.contentEncoding,
  ].map((value) => value ?? null);
  return createHash('sha256')
    .update(canonicalize(identity))
    .update('\n')
    .update(message.content)
    .digest('hex');
}
export function readMetadata(
  message: Message,
  retry: boolean | 'fallido',
  now = Date.now(),
): Metadata {
  const headers: Record<string, unknown> = message.properties.headers ?? {};
  const attempt =
    headers['x-audit-intento'] === undefined ? 0 : headers['x-audit-intento'];
  const replays =
    headers['x-audit-reenvios'] === undefined ? 0 : headers['x-audit-reenvios'];
  const date = headers['x-audit-no-antes'];
  const id = headers['x-audit-failure-id'];
  const notBefore = typeof date === 'string' ? Date.parse(date) : 0;
  const reserved = Object.keys(headers).filter((key) =>
    key.startsWith('x-audit-'),
  );
  const allowed = [
    'x-audit-intento',
    'x-audit-reenvios',
    'x-audit-no-antes',
    'x-audit-failure-id',
    'x-audit-codigo',
  ];
  if (
    !Number.isInteger(attempt) ||
    typeof attempt !== 'number' ||
    attempt < 0 ||
    attempt > 3 ||
    !Number.isInteger(replays) ||
    typeof replays !== 'number' ||
    replays < 0 ||
    replays > 1 ||
    reserved.some((key) => !allowed.includes(key)) ||
    (reserved.length > 0 &&
      (id !== fingerprint(message) ||
        !allowed.every((key) => Object.hasOwn(headers, key)) ||
        typeof headers['x-audit-codigo'] !== 'string' ||
        !/^[A-Z_]{1,40}$/.test(headers['x-audit-codigo']))) ||
    (date !== undefined &&
      (typeof date !== 'string' ||
        !Number.isFinite(notBefore) ||
        new Date(notBefore).toISOString() !== date ||
        notBefore > now + 35000)) ||
    (retry === true && (attempt === 0 || date === undefined)) ||
    (retry === false && attempt !== 0)
  )
    throw new MetadataError();
  return { attempt, replays, notBefore };
}
export function transferProperties(
  message: Message,
  metadata: Metadata,
  code: string,
): Options.Publish {
  const origin = message.properties;
  return {
    persistent: true,
    mandatory: true,
    contentType: origin.contentType,
    contentEncoding: origin.contentEncoding,
    messageId: origin.messageId,
    correlationId: origin.correlationId,
    type: origin.type,
    headers: {
      'x-audit-intento': metadata.attempt,
      'x-audit-reenvios': metadata.replays,
      'x-audit-no-antes': new Date(metadata.notBefore).toISOString(),
      'x-audit-failure-id': fingerprint(message),
      'x-audit-codigo': code,
    },
  };
}
