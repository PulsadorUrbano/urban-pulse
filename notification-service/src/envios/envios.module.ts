import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { BackendService } from '../backend/backend.service.js';
import type { ConfiguracionCorreo } from '../configuracion/entorno.js';
import { CorreoModule } from '../correo/correo.module.js';
import { CorreoService } from '../correo/correo.service.js';
import type { CanalAviso } from '../generated/prisma/client.js';
import { PrismaService } from '../persistencia/prisma.service.js';
import { PushService } from '../push/push.service.js';
import { EnviosService } from './envios.service.js';
import { PlanificadorService } from './planificador.service.js';
import { RecibosService } from './recibos.service.js';

@Module({})
export class EnviosModule {
  static configurar(correo: ConfiguracionCorreo, canales: readonly CanalAviso[]): DynamicModule {
    return {
      module: EnviosModule,
      imports: [CorreoModule.configurar(correo)],
      providers: [
        { provide: PushService, useFactory: () => new PushService() },
        {
          provide: PlanificadorService,
          inject: [PrismaService, BackendService, CorreoService, PushService],
          useFactory: (
            prisma: PrismaService,
            backend: BackendService,
            servicioCorreo: CorreoService,
            push: PushService,
          ) =>
            new PlanificadorService(
              new EnviosService(prisma, backend, servicioCorreo, push, canales),
              new RecibosService(prisma, backend, push),
              canales,
            ),
        },
      ],
    };
  }
}
