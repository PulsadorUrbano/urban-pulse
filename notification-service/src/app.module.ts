import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { PersistenciaModule } from './persistencia/persistencia.module.js';
import { SaludModule } from './salud/salud.module.js';

@Module({})
export class AppModule {
  static configurar(databaseUrl: string): DynamicModule {
    return {
      module: AppModule,
      imports: [PersistenciaModule.configurar(databaseUrl), SaludModule],
    };
  }
}
