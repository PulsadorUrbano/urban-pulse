import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AccesoNotificacionesGuard } from '../guards/acceso-notificaciones.guard.js';
import { DestinatariosPipe } from '../pipes/destinatarios.pipe.js';
import { DestinatariosService } from '../services/destinatarios.service.js';
import type {
  ConsultaDestinatarios,
  RespuestaDestinatarios,
} from '../types/destinatarios.js';

/** Ruta entre servicios: la consume notification-service, no los frontends. */
@ApiExcludeController()
@Controller('internal/incidents')
@UseGuards(AccesoNotificacionesGuard)
export class DestinatariosController {
  constructor(private readonly destinatarios: DestinatariosService) {}

  @Get(':id/recipients')
  @Header('Cache-Control', 'no-store')
  consultar(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(DestinatariosPipe) consulta: ConsultaDestinatarios,
  ): Promise<RespuestaDestinatarios> {
    return this.destinatarios.consultar(id, consulta);
  }
}
