import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ConsultasAuditoriaController } from './controllers/consultas-auditoria.controller.js';
import {
  AccesoAuditoriaGuard,
  IdentidadAuditoriaService,
} from './acceso-auditoria.guard.js';
import { ClienteAuditoriaService } from './cliente-auditoria.service.js';
import { correlacion, type PeticionConsulta } from './errores.js';
@Module({
  imports: [AuthModule],
  controllers: [ConsultasAuditoriaController],
  providers: [
    AccesoAuditoriaGuard,
    IdentidadAuditoriaService,
    ClienteAuditoriaService,
  ],
})
export class ConsultasAuditoriaModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply((req: PeticionConsulta, _res: unknown, next: () => void) => {
        correlacion(req);
        next();
      })
      .forRoutes(ConsultasAuditoriaController);
  }
}
