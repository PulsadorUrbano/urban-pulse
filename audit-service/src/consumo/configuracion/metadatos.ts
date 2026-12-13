import { createHash } from 'node:crypto';
import type { Message, Options } from 'amqplib';
import { canonico } from '../services/persistir-evento.service.js';

export const EXCHANGE = 'urbanpulse.audit';
export const COLA = 'urbanpulse.audit.events';
export const COLA_REINTENTOS = 'urbanpulse.audit.retry';
export const COLA_FALLIDOS = 'urbanpulse.audit.failed';
export const ESPERAS = [1000, 5000, 30000] as const;
export interface Metadatos { intento: number; reenvios: number; noAntes: number }
export class ErrorMetadatos extends Error {
  constructor() { super('METADATOS_INVALIDOS'); }
}
export function huella(mensaje: Pick<Message, 'content' | 'properties'>): string {
  const propiedades = mensaje.properties;
  const identidad = [propiedades.messageId, propiedades.correlationId, propiedades.type, propiedades.contentType, propiedades.contentEncoding].map(valor => valor ?? null);
  return createHash('sha256').update(canonico(identidad)).update('\n').update(mensaje.content).digest('hex');
}
export function leerMetadatos(mensaje: Message, reintento: boolean | 'fallido', ahora = Date.now()): Metadatos {
  const cabeceras: Record<string, unknown> = mensaje.properties.headers ?? {};
  const intento = cabeceras['x-audit-intento'] === undefined ? 0 : cabeceras['x-audit-intento'];
  const reenvios = cabeceras['x-audit-reenvios'] === undefined ? 0 : cabeceras['x-audit-reenvios'];
  const fecha = cabeceras['x-audit-no-antes'];
  const id = cabeceras['x-audit-failure-id'];
  const noAntes = typeof fecha === 'string' ? Date.parse(fecha) : 0;
  const reservadas = Object.keys(cabeceras).filter(clave => clave.startsWith('x-audit-'));
  const admitidas = ['x-audit-intento', 'x-audit-reenvios', 'x-audit-no-antes', 'x-audit-failure-id', 'x-audit-codigo'];
  if (!Number.isInteger(intento) || typeof intento !== 'number' || intento < 0 || intento > 3 ||
    !Number.isInteger(reenvios) || typeof reenvios !== 'number' || reenvios < 0 || reenvios > 1 ||
    reservadas.some(clave => !admitidas.includes(clave)) ||
    (reservadas.length > 0 && (id !== huella(mensaje) || !admitidas.every(clave => Object.hasOwn(cabeceras, clave)) || typeof cabeceras['x-audit-codigo'] !== 'string' || !/^[A-Z_]{1,40}$/.test(cabeceras['x-audit-codigo']))) ||
    (fecha !== undefined && (typeof fecha !== 'string' || !Number.isFinite(noAntes) || new Date(noAntes).toISOString() !== fecha || noAntes > ahora + 35000)) ||
    (reintento === true && (intento === 0 || fecha === undefined)) || (reintento === false && intento !== 0)) throw new ErrorMetadatos();
  return { intento, reenvios, noAntes };
}
export function propiedadesTraslado(mensaje: Message, metadatos: Metadatos, codigo: string): Options.Publish {
  const origen = mensaje.properties;
  return {
    persistent: true, mandatory: true,
    contentType: origen.contentType, contentEncoding: origen.contentEncoding,
    messageId: origen.messageId, correlationId: origen.correlationId, type: origen.type,
    headers: {
      'x-audit-intento': metadatos.intento, 'x-audit-reenvios': metadatos.reenvios,
      'x-audit-no-antes': new Date(metadatos.noAntes).toISOString(),
      'x-audit-failure-id': huella(mensaje), 'x-audit-codigo': codigo,
    },
  };
}
