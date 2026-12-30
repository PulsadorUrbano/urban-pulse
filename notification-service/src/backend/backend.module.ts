import { Global, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { ConfiguracionBackend } from '../configuracion/entorno.js';
import { BackendService } from './backend.service.js';

@Global()
@Module({})
export class BackendModule {
  static configurar(configuracion: ConfiguracionBackend): DynamicModule {
    return {
      module: BackendModule,
      providers: [{ provide: BackendService, useFactory: () => new BackendService(configuracion) }],
      exports: [BackendService],
    };
  }
}
