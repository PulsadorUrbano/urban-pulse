import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { SaludModule } from './salud/salud.module.js';
import { PersistenciaModule } from './persistencia/persistencia.module.js';
import { ConsumoModule } from './consumo/consumo.module.js';
import type { ConfiguracionConsumo } from './configuracion/entorno.js';

@Module({})
export class AppModule {
  static configurar(databaseUrl: string, consumo: ConfiguracionConsumo = { habilitado: false, url: '' }): DynamicModule {
    return {
      module: AppModule,
      imports: [PersistenciaModule.configurar(databaseUrl), SaludModule, ConsumoModule.configurar(consumo)],
    };
  }
}
