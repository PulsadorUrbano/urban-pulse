import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { ConfiguracionEntorno } from './configuracion/entorno.js';
import { ConsumoModule } from './consumo/consumo.module.js';
import { CorreoModule } from './correo/correo.module.js';
import { PersistenciaModule } from './persistencia/persistencia.module.js';
import { SaludModule } from './salud/salud.module.js';

@Module({})
export class AppModule {
  static configurar({ databaseUrl, consumo, correo }: ConfiguracionEntorno): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PersistenciaModule.configurar(databaseUrl),
        CorreoModule.configurar(correo),
        ConsumoModule.configurar(consumo),
        SaludModule,
      ],
    };
  }
}
