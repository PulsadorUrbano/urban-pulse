import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { ConfiguracionCorreo } from '../configuracion/entorno.js';
import { CorreoService } from './correo.service.js';

@Module({})
export class CorreoModule {
  static configurar(configuracion: ConfiguracionCorreo): DynamicModule {
    return {
      module: CorreoModule,
      providers: [{ provide: CorreoService, useFactory: () => new CorreoService(configuracion) }],
      exports: [CorreoService],
    };
  }
}
