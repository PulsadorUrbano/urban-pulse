import { Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import type { Channel, ConsumeMessage } from 'amqplib';
import { validateEvent } from '../validation/validate-event.js';
import { InvalidEventError } from '../validation/event-error.js';
import {
  EVENTS_QUEUE,
  RETRY_QUEUE,
  MetadataError,
  RETRY_DELAYS,
  fingerprint,
  readMetadata,
  transferProperties,
} from '../config/metadata.js';
import type { Metadata } from '../config/metadata.js';
import { EventStoreService } from './event-store.service.js';
import {
  wait,
  ConsumerTransportService,
} from './consumer-transport.service.js';
import type { ConsumerSession } from './consumer-transport.service.js';
import type { ObservabilityService } from '../../observability/observability.service.js';

export class AuditConsumerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(AuditConsumerService.name);
  private readonly stop = new AbortController();
  private readonly jobs = new Set<Promise<void>>();
  private cycle?: Promise<void>;
  private session?: ConsumerSession;
  private tags: { channel: Channel; tag: string }[] = [];
  private connectionFailures = 0;

  constructor(
    private readonly persistence: EventStoreService,
    private readonly transport: ConsumerTransportService,
    private readonly enabled: boolean,
    private readonly observability?: ObservabilityService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.enabled && !this.cycle) this.cycle = this.run();
  }

  private async run(): Promise<void> {
    while (!this.stop.signal.aborted) {
      let session: ConsumerSession | undefined;
      try {
        session = await this.transport.open();
        this.session = session;
        if (this.stop.signal.aborted) break;
        this.tags = [];
        for (const [channel, queue, isRetry] of [
          [session.main, EVENTS_QUEUE, false],
          [session.retries, RETRY_QUEUE, true],
        ] as const) {
          const current = session;
          const consumerInstance = await channel.consume(
            queue,
            (message) => {
              if (!message) {
                this.transport.invalidate(current);
                return;
              }
              if (this.stop.signal.aborted) return;
              const job = this.processDelivery(
                current,
                channel,
                message,
                isRetry,
              ).catch(() => this.transport.invalidate(current));
              this.jobs.add(job);
              void job.finally(() => this.jobs.delete(job));
            },
            { noAck: false },
          );
          this.tags.push({ channel, tag: consumerInstance.consumerTag });
        }
        await wait(2147483647, session.controller.signal);
      } catch {
        this.logger.warn(
          'Consumidor de auditoría temporalmente no disponible.',
        );
      } finally {
        if (session) this.transport.invalidate(session);
        this.session = undefined;
        this.tags = [];
      }
      if (!this.stop.signal.aborted)
        await wait(
          Math.min(60000, 1000 * 2 ** Math.min(this.connectionFailures++, 6)),
          this.stop.signal,
        );
    }
  }

  async processDelivery(
    session: ConsumerSession,
    channel: Channel,
    message: ConsumeMessage,
    isRetry: boolean,
  ): Promise<void> {
    let metadata: Metadata = { attempt: 0, replays: 1, notBefore: 0 };
    let code: string | undefined;
    let transient = false;
    let validatedEvent: unknown;
    try {
      metadata = readMetadata(message, isRetry);
      if (metadata.notBefore > Date.now())
        await wait(metadata.notBefore - Date.now(), session.controller.signal);
      if (session.controller.signal.aborted || this.stop.signal.aborted) return;
      const event = validateEvent(message.content, message.properties);
      validatedEvent = event;
      const result = await this.persistence.process(event);
      if (result === 'INSERTADO' || result === 'DUPLICADO') {
        this.observability?.consumer(
          result === 'INSERTADO' ? 'insertado' : 'duplicado',
          event,
        );
        if (!session.controller.signal.aborted) {
          channel.ack(message, false);
          this.connectionFailures = 0;
        }
        return;
      }
      code = result;
    } catch (error: unknown) {
      if (error instanceof InvalidEventError) code = error.code;
      else if (error instanceof MetadataError) code = 'METADATOS_INVALIDOS';
      else {
        code = 'TRANSITORIO';
        transient = true;
      }
    }
    if (session.controller.signal.aborted || this.stop.signal.aborted) return;
    const shouldRetry = transient && metadata.attempt < RETRY_DELAYS.length;
    if (shouldRetry)
      metadata = {
        ...metadata,
        notBefore: Date.now() + RETRY_DELAYS[metadata.attempt]!,
        attempt: metadata.attempt + 1,
      };
    else if (transient) code = 'REINTENTOS_AGOTADOS';
    await this.transport.publish(
      session,
      shouldRetry ? 'incident.retry' : 'incident.failed',
      message.content,
      transferProperties(message, metadata, code!),
    );
    this.observability?.consumer(
      shouldRetry ? 'retry' : 'failed',
      validatedEvent,
    );
    if (!session.controller.signal.aborted) {
      channel.ack(message, false);
      this.connectionFailures = 0;
    }
    if (!shouldRetry)
      this.logger.warn(
        `Fallo de auditoría conservado: ${code}; failure-id=${fingerprint(message)}`,
      );
  }

  async onModuleDestroy(): Promise<void> {
    this.stop.abort();
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), 5000);
    const drain = async () => {
      await Promise.allSettled(
        this.tags.map(({ channel, tag }) => channel.cancel(tag)),
      );
      await Promise.allSettled(this.jobs);
    };
    try {
      await Promise.race([drain(), wait(5000, deadline.signal)]);
    } finally {
      clearTimeout(timer);
      deadline.abort();
      this.transport.close();
      if (this.session) this.session.controller.abort();
    }
    if (this.cycle) await this.cycle;
  }
}
