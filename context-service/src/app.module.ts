import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ContextModule } from './context/index.js';
import { HealthModule } from './health/health.module.js';
import { IngestionModule } from './ingestion/index.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SourcesRegistryModule } from './sources/sources-registry.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    PrismaModule,
    HealthModule,
    IngestionModule,
    SourcesRegistryModule,
    ContextModule,
  ],
})
export class AppModule {}
