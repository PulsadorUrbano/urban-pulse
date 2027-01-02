import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { HealthModule } from './health/health.module.js';
import { PersistenceModule } from './persistence/persistence.module.js';
import { ConsumerModule } from './consumer/consumer.module.js';
import type { ConsumerConfig } from './config/environment.js';
import { QueriesModule } from './queries/queries.module.js';
import type { QueryConfig } from './queries/config.js';
import type { MetricsConfig } from './observability/config.js';
import { ObservabilityModule } from './observability/observability.module.js';

@Module({})
export class AppModule {
  static configure(
    databaseUrl: string,
    consumer: ConsumerConfig = { enabled: false, url: '' },
    queries: QueryConfig = {
      enabled: false,
      token: '',
      cursorKey: Buffer.alloc(0),
    },
    metricsValue: MetricsConfig = { enabled: false, token: '' },
    metricsUrl = consumer.url,
  ): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ObservabilityModule.configure(metricsValue, metricsUrl),
        PersistenceModule.configure(databaseUrl),
        HealthModule,
        ConsumerModule.configure(consumer),
        QueriesModule.configure(queries),
      ],
    };
  }
}
