import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { ConfiguracionConsumo } from '../configuracion/entorno.js';
import { ConsumidorService } from './consumidor.service.js';
import { ProcesadorEventosService } from './procesador-eventos.service.js';
import { RegistroEventosService } from './registro-eventos.service.js';

@Module({})
export class ConsumoModule {
  static configurar(configuracion: ConfiguracionConsumo): DynamicModule {
    return {
      module: ConsumoModule,
      providers: [
        RegistroEventosService,
        ProcesadorEventosService,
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
