import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { BackendModule } from './backend/backend.module.js';
import type { ConfiguracionEntorno } from './configuracion/entorno.js';
import { ConsumoModule } from './consumo/consumo.module.js';
import { EnviosModule } from './envios/envios.module.js';
import type { CanalAviso } from './generated/prisma/client.js';
import { PersistenciaModule } from './persistencia/persistencia.module.js';
import { SaludModule } from './salud/salud.module.js';

@Module({})
export class AppModule {
  static configurar({
    databaseUrl,
    backend,
    consumo,
    correo,
    push,
  }: ConfiguracionEntorno): DynamicModule {
    const canales: CanalAviso[] = [
      ...(correo.habilitado ? (['correo'] as const) : []),
      ...(push.habilitado ? (['push'] as const) : []),
    ];
    return {
      module: AppModule,
      imports: [
        PersistenciaModule.configurar(databaseUrl),
        BackendModule.configurar(backend),
        EnviosModule.configurar(correo, canales),
        ConsumoModule.configurar(consumo, canales),
        SaludModule,
      ],
    };
  }
}
