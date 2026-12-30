import { Body, Controller, Delete, HttpCode, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { TokenPushDto } from '../../dispositivos/dto/token-push.dto.js';
import { TokenPushPipe } from '../../dispositivos/pipes/token-push.pipe.js';
import { DispositivosService } from '../../dispositivos/services/dispositivos.service.js';
import { AccesoNotificacionesGuard } from '../guards/acceso-notificaciones.guard.js';

/** Ruta entre servicios: la consume notification-service, no los frontends. */
@ApiExcludeController()
@Controller('internal/push-tokens')
@UseGuards(AccesoNotificacionesGuard)
export class TokensPushController {
  constructor(private readonly dispositivos: DispositivosService) {}

  @Delete()
  @HttpCode(204)
  eliminar(@Body(new TokenPushPipe()) { token }: TokenPushDto): Promise<void> {
    return this.dispositivos.eliminarInvalido(token);
  }
}
