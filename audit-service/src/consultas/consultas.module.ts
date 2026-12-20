import { Module, type DynamicModule } from '@nestjs/common';
import {
  AccesoInternoGuard,
  CONFIGURACION_CONSULTAS,
} from './acceso-interno.guard.js';
import { ConsultasController } from './consultas.controller.js';
import type { ConfiguracionConsultas } from './configuracion.js';
import { ConsultasService } from './consultas.service.js';
@Module({})
export class ConsultasModule {
  static configurar(configuracion: ConfiguracionConsultas): DynamicModule {
    return {
      module: ConsultasModule,
      controllers: configuracion.habilitado ? [ConsultasController] : [],
      providers: configuracion.habilitado
        ? [
            { provide: CONFIGURACION_CONSULTAS, useValue: configuracion },
            AccesoInternoGuard,
            ConsultasService,
          ]
        : [],
    };
  }
}
