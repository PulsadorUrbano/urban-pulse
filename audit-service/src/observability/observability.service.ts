import { Logger } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry } from 'prom-client';
import type { MetricsConfig } from './config.js';

export type PublicationResult = 'confirmado' | 'fallo' | 'marcado_incierto';
export type ConsumerResult = 'insertado' | 'duplicado' | 'retry' | 'failed';
export type Source = 'sql' | 'amqp';
export const QUEUES = ['events', 'retry', 'failed'] as const;
export type Queue = (typeof QUEUES)[number];
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Registro privado de una aplicación; ninguna operación de telemetría propaga errores. */
export class ObservabilityService {
  readonly registry = new Registry();
  private readonly logger = new Logger('Auditoria');
  private readonly publications;
  private readonly consumptions;
  private readonly queries;
  private readonly durations;
  private readonly pending;
  private readonly age;
  private readonly queues;
  private readonly collection;
  private readonly collectionTimestamp;

  constructor(readonly config: MetricsConfig) {
    const registries = { registers: [this.registry] };
    this.publications = new Counter({
      ...registries,
      name: 'urbanpulse_audit_publish_total',
      help: 'Intentos de publicación finalizados; no eventos únicos.',
      labelNames: ['resultado'] as const,
    });
    this.consumptions = new Counter({
      ...registries,
      name: 'urbanpulse_audit_consume_total',
      help: 'Resultados de procesamiento o traslado confirmado; no eventos únicos.',
      labelNames: ['resultado'] as const,
    });
    this.queries = new Counter({
      ...registries,
      name: 'urbanpulse_audit_query_total',
      help: 'Consultas HTTP terminadas por ruta y estado.',
      labelNames: ['ruta', 'estado'] as const,
    });
    this.durations = new Histogram({
      ...registries,
      name: 'urbanpulse_audit_query_duration_seconds',
      help: 'Duración de consultas HTTP hasta terminar la respuesta.',
      labelNames: ['ruta', 'estado'] as const,
      buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
    });
    // La etiqueta fuente permite retirar las muestras sin publicar un cero ficticio.
    this.pending = new Gauge({
      ...registries,
      name: 'urbanpulse_audit_outbox_pending',
      help: 'Filas pendientes de publicación, incluidas reservas.',
      labelNames: ['fuente'] as const,
    });
    this.age = new Gauge({
      ...registries,
      name: 'urbanpulse_audit_outbox_oldest_pending_seconds',
      help: 'Antigüedad del pendiente más antiguo con reloj SQL.',
      labelNames: ['fuente'] as const,
    });
    this.queues = new Gauge({
      ...registries,
      name: 'urbanpulse_audit_queue_ready',
      help: 'Mensajes listos; excluye entregas sin ack.',
      labelNames: ['cola'] as const,
    });
    this.collection = new Gauge({
      ...registries,
      name: 'urbanpulse_audit_collection_success',
      help: 'Éxito del último muestreo: 1 o 0.',
      labelNames: ['fuente'] as const,
    });
    this.collectionTimestamp = new Gauge({
      ...registries,
      name: 'urbanpulse_audit_collection_timestamp_seconds',
      help: 'Fecha Unix del último muestreo correcto, 0 si nunca lo hubo.',
      labelNames: ['fuente'] as const,
    });
  }

  private safely(actionValue: () => void): void {
    try {
      actionValue();
    } catch {
      /* La telemetría no altera la operación observada. */
    }
  }

  private log(stage: string, result: string, identity?: unknown): void {
    const ids: Record<string, string> = {};
    if (identity !== null && typeof identity === 'object') {
      for (const field of ['eventId', 'correlationId'] as const) {
        const value =
          field in identity
            ? (identity as Record<string, unknown>)[field]
            : undefined;
        if (typeof value === 'string' && UUID.test(value)) ids[field] = value;
      }
    }
    this.safely(() =>
      this.logger.log(
        JSON.stringify({ etapa: stage, resultado: result, ...ids }),
      ),
    );
  }

  publication(result: PublicationResult, event: unknown): void {
    this.safely(() => {
      if (!['confirmado', 'fallo', 'marcado_incierto'].includes(result)) return;
      this.log('publicacion', result, event);
      if (this.config.enabled) this.publications.inc({ resultado: result });
    });
  }

  consumer(result: ConsumerResult, event?: unknown): void {
    this.safely(() => {
      if (!['insertado', 'duplicado', 'retry', 'failed'].includes(result))
        return;
      this.log('consumo', result, event);
      if (this.config.enabled) this.consumptions.inc({ resultado: result });
    });
  }

  query(
    route: 'listado' | 'detalle' | 'estadisticas',
    statusValue: string,
    seconds: number,
    correlationId: string,
  ): void {
    this.safely(() => {
      if (
        !['listado', 'detalle', 'estadisticas'].includes(route) ||
        !/^[1-5]\d\d$|^abortada$/.test(statusValue) ||
        !Number.isFinite(seconds) ||
        seconds < 0
      )
        return;
      this.safely(() =>
        this.logger.log(
          JSON.stringify({
            etapa: 'consulta',
            ruta: route,
            estado: statusValue,
            duracionMs: Math.round(seconds * 1000),
            ...(UUID.test(correlationId) ? { correlationId } : {}),
          }),
        ),
      );
      if (this.config.enabled) {
        this.queries.inc({ ruta: route, estado: statusValue });
        this.durations.observe({ ruta: route, estado: statusValue }, seconds);
      }
    });
  }

  initializeSource(source: Source): void {
    this.collection.set({ fuente: source }, 0);
    this.collectionTimestamp.set({ fuente: source }, 0);
  }
  failSource(source: Source): void {
    this.collection.set({ fuente: source }, 0);
    if (source === 'sql') {
      this.pending.remove('sql');
      this.age.remove('sql');
    } else for (const queue of QUEUES) this.queues.remove(queue);
  }
  sampleSql(pending: number, age: number): void {
    if (
      !Number.isSafeInteger(pending) ||
      pending < 0 ||
      !Number.isFinite(age) ||
      age < 0
    )
      throw new Error('MUESTRA_INVALIDA');
    this.pending.set({ fuente: 'sql' }, pending);
    this.age.set({ fuente: 'sql' }, age);
    this.succeed('sql');
  }
  sampleQueues(values: Readonly<Record<Queue, number>>): void {
    if (
      QUEUES.some(
        (queue) => !Number.isSafeInteger(values[queue]) || values[queue] < 0,
      )
    )
      throw new Error('MUESTRA_INVALIDA');
    for (const queue of QUEUES) this.queues.set({ cola: queue }, values[queue]);
    this.succeed('amqp');
  }
  private succeed(source: Source): void {
    this.collection.set({ fuente: source }, 1);
    this.collectionTimestamp.set({ fuente: source }, Date.now() / 1000);
  }
}
