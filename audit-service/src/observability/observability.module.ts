import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import type { MetricsConfig } from './config.js';
import { QueriesMiddleware } from './queries.middleware.js';
import { MetricsController } from './metrics.controller.js';
import { ObservabilityService } from './observability.service.js';
import { QueueMetricsService } from './queue-metrics.service.js';

@Global()
@Module({})
export class ObservabilityModule implements NestModule {
  constructor(
    @Inject(ObservabilityService)
    private readonly observability: ObservabilityService,
  ) {}
  static configure(config: MetricsConfig, url: string): DynamicModule {
    return {
      module: ObservabilityModule,
      controllers: config.enabled ? [MetricsController] : [],
      providers: [
        {
          provide: ObservabilityService,
          useFactory: () => new ObservabilityService(config),
        },
        {
          provide: QueueMetricsService,
          inject: [ObservabilityService],
          useFactory: (observability: ObservabilityService) =>
            new QueueMetricsService(observability, url),
        },
      ],
      exports: [ObservabilityService],
    };
  }
  configure(consumer: MiddlewareConsumer): void {
    const middleware = new QueriesMiddleware(this.observability);
    consumer.apply(middleware.use.bind(middleware)).forRoutes('{*path}');
  }
}
