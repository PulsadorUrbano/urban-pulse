import { Module } from '@nestjs/common';
import { DispositivosModule } from '../dispositivos/dispositivos.module.js';
import {
  configurarTokenNotificaciones,
  TOKEN_NOTIFICACIONES,
} from './configuracion.js';
import { DestinatariosController } from './controllers/destinatarios.controller.js';
import { TokensPushController } from './controllers/tokens-push.controller.js';
import { AccesoNotificacionesGuard } from './guards/acceso-notificaciones.guard.js';
import { DestinatariosService } from './services/destinatarios.service.js';

@Module({
  imports: [DispositivosModule],
  controllers: [DestinatariosController, TokensPushController],
  providers: [
    DestinatariosService,
    AccesoNotificacionesGuard,
    {
      provide: TOKEN_NOTIFICACIONES,
      useFactory: () => configurarTokenNotificaciones(process.env),
    },
  ],
})
export class NotificacionesModule {}
