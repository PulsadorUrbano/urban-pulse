import { connect, type ChannelModel } from 'amqplib';
import { SamplingService } from './sampling.service.js';
import { ObservabilityService, type Queue } from './observability.service.js';

export class QueueMetricsService extends SamplingService {
  private controller?: AbortController;
  constructor(
    observability: ObservabilityService,
    private readonly url: string,
  ) {
    super(observability, 'amqp');
  }
  protected async collect(): Promise<void> {
    if (!this.url) throw new Error('AMQP_NO_CONFIGURADO');
    const controller = new AbortController();
    this.controller = controller;
    let connection: ChannelModel | undefined;
    const cancelled = new Promise<never>((_, rejectValue) =>
      controller.signal.addEventListener(
        'abort',
        () => rejectValue(new Error('MUESTREO_INTERRUMPIDO')),
        { once: true },
      ),
    );
    const timer = setTimeout(() => controller.abort(), 2000);
    const read = async () => {
      connection = await connect(this.url, {
        timeout: 2000,
        signal: controller.signal,
      });
      connection.on('error', () => controller.abort());
      if (controller.signal.aborted) {
        void connection.close().catch(() => undefined);
        throw new Error('CERRADO');
      }
      const channel = await connection.createChannel();
      channel.on('error', () => controller.abort());
      const values = {} as Record<Queue, number>;
      for (const queue of ['events', 'retry', 'failed'] as const) {
        const statusValue = await channel.checkQueue(
          'urbanpulse.audit.' + queue,
        );
        values[queue] = statusValue.messageCount;
      }
      await channel.close();
      await connection.close();
      return values;
    };
    try {
      const values = await Promise.race([read(), cancelled]);
      if (!this.stopped) this.observability.sampleQueues(values);
    } finally {
      clearTimeout(timer);
      controller.abort();
      if (connection) void connection.close().catch(() => undefined);
      if (this.controller === controller) this.controller = undefined;
    }
  }
  protected async close(): Promise<void> {
    this.controller?.abort();
  }
}
