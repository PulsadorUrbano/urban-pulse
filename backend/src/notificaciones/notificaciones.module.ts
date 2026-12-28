import { Module } from '@nestjs/common';
import {
  configurarTokenNotificaciones,
  TOKEN_NOTIFICACIONES,
} from './configuracion.js';
import { DestinatariosController } from './controllers/destinatarios.controller.js';
import { AccesoNotificacionesGuard } from './guards/acceso-notificaciones.guard.js';
import { DestinatariosService } from './services/destinatarios.service.js';

@Module({
  controllers: [DestinatariosController],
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
