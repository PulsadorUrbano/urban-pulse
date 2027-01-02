import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { ConsumerConfig } from '../config/environment.js';
import { EventStoreService } from './services/event-store.service.js';
import { GapDetectorService } from './services/gap-detector.service.js';
import { AuditConsumerService } from './services/audit-consumer.service.js';
import { ConsumerTransportService } from './services/consumer-transport.service.js';
import { ObservabilityService } from '../observability/observability.service.js';

@Module({})
export class ConsumerModule {
  static configure(config: ConsumerConfig): DynamicModule {
    return {
      module: ConsumerModule,
      providers: [
        EventStoreService,
        GapDetectorService,
        {
          provide: ConsumerTransportService,
          useFactory: () => new ConsumerTransportService(config.url),
        },
        {
          provide: AuditConsumerService,
          inject: [
            EventStoreService,
            ConsumerTransportService,
            { token: ObservabilityService, optional: true },
          ],
          useFactory: (
            persistence: EventStoreService,
            transport: ConsumerTransportService,
            observability?: ObservabilityService,
          ) =>
            new AuditConsumerService(
              persistence,
              transport,
              config.enabled,
              observability,
            ),
        },
      ],
      exports: [EventStoreService, GapDetectorService],
    };
  }
}
