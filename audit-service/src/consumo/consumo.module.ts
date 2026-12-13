import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { ConfiguracionConsumo } from '../configuracion/entorno.js';
import { PersistirEventoService } from './services/persistir-evento.service.js';
import { DetectarHuecosService } from './services/detectar-huecos.service.js';
import { ConsumidorAuditoriaService } from './services/consumidor-auditoria.service.js';
import { TransporteConsumidorService } from './services/transporte-consumidor.service.js';

@Module({})
export class ConsumoModule {
  static configurar(configuracion: ConfiguracionConsumo): DynamicModule {
    return { module: ConsumoModule, providers: [
      PersistirEventoService, DetectarHuecosService,
      { provide: TransporteConsumidorService, useFactory: () => new TransporteConsumidorService(configuracion.url) },
      { provide: ConsumidorAuditoriaService, inject: [PersistirEventoService, TransporteConsumidorService], useFactory: (persistencia: PersistirEventoService, transporte: TransporteConsumidorService) => new ConsumidorAuditoriaService(persistencia, transporte, configuracion.habilitado) },
    ], exports: [PersistirEventoService, DetectarHuecosService] };
  }
}
