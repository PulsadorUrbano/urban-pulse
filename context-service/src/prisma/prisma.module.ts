import { Global, Module } from '@nestjs/common';
import { DbSyncService } from './db-sync.service.js';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [DbSyncService, PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
