import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { ConfiguracionConsumo } from '../configuracion/entorno.js';
import { BackendService } from '../backend/backend.service.js';
import type { CanalAviso } from '../generated/prisma/client.js';
import { ConsumidorService } from './consumidor.service.js';
import { ProcesadorEventosService } from './procesador-eventos.service.js';
import { RegistroEventosService } from './registro-eventos.service.js';

@Module({})
export class ConsumoModule {
  static configurar(
    configuracion: ConfiguracionConsumo,
    canales: readonly CanalAviso[],
  ): DynamicModule {
    return {
      module: ConsumoModule,
      providers: [
        RegistroEventosService,
        {
          provide: ProcesadorEventosService,
          inject: [RegistroEventosService, BackendService],
          useFactory: (registro: RegistroEventosService, backend: BackendService) =>
            new ProcesadorEventosService(registro, backend, canales),
        },
        {
          provide: ConsumidorService,
          inject: [ProcesadorEventosService],
          useFactory: (procesador: ProcesadorEventosService) =>
            new ConsumidorService(procesador, configuracion),
        },
      ],
    };
  }
}
