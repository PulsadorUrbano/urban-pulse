import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { SaludModule } from './salud/salud.module.js';
import { PersistenciaModule } from './persistencia/persistencia.module.js';
import { ConsumoModule } from './consumo/consumo.module.js';
import type { ConfiguracionConsumo } from './configuracion/entorno.js';
import { ConsultasModule } from './consultas/consultas.module.js';
import type { ConfiguracionConsultas } from './consultas/configuracion.js';
import type { ConfiguracionMetricas } from './observabilidad/configuracion.js';
import { ObservabilidadModule } from './observabilidad/observabilidad.module.js';

@Module({})
export class AppModule {
  static configurar(
    databaseUrl: string,
    consumo: ConfiguracionConsumo = { habilitado: false, url: '' },
    consultas: ConfiguracionConsultas = {
      habilitado: false,
      token: '',
      claveCursor: Buffer.alloc(0),
    },
    metricas: ConfiguracionMetricas = { habilitado: false, token: '' },
    urlMetricas = consumo.url,
  ): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ObservabilidadModule.configurar(metricas, urlMetricas),
        PersistenciaModule.configurar(databaseUrl),
        SaludModule,
        ConsumoModule.configurar(consumo),
        ConsultasModule.configurar(consultas),
      ],
    };
  }
}
