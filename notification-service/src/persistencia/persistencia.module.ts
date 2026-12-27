import { Global, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { PrismaService } from './prisma.service.js';

@Global()
@Module({})
export class PersistenciaModule {
  static configurar(databaseUrl: string): DynamicModule {
    return {
      module: PersistenciaModule,
      providers: [{ provide: PrismaService, useFactory: () => new PrismaService(databaseUrl) }],
      exports: [PrismaService],
    };
  }
}
