import { Global, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({})
export class PersistenceModule {
  static configure(databaseUrl: string): DynamicModule {
    return {
      module: PersistenceModule,
      providers: [
        {
          provide: PrismaService,
          useFactory: () => new PrismaService(databaseUrl),
        },
      ],
      exports: [PrismaService],
    };
  }
}
