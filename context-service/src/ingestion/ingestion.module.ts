import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { HttpDownloadService } from './http-download.service.js';
import { IngestionOrchestratorService } from './ingestion-orchestrator.service.js';
import { IngestionSchedulerService } from './ingestion-scheduler.service.js';

@Module({
  imports: [PrismaModule],
  providers: [
    HttpDownloadService,
    IngestionOrchestratorService,
    IngestionSchedulerService,
  ],
  exports: [
    HttpDownloadService,
    IngestionOrchestratorService,
    IngestionSchedulerService,
  ],
})
export class IngestionModule {}
