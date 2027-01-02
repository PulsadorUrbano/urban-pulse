import { Module, type DynamicModule } from '@nestjs/common';
import { InternalAccessGuard, QUERY_CONFIG } from './internal-access.guard.js';
import { QueriesController } from './queries.controller.js';
import type { QueryConfig } from './config.js';
import { QueriesService } from './queries.service.js';
@Module({})
export class QueriesModule {
  static configure(config: QueryConfig): DynamicModule {
    return {
      module: QueriesModule,
      controllers: config.enabled ? [QueriesController] : [],
      providers: config.enabled
        ? [
            { provide: QUERY_CONFIG, useValue: config },
            InternalAccessGuard,
            QueriesService,
          ]
        : [],
    };
  }
}
