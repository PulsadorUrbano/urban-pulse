import {
  Controller,
  Get,
  Header,
  Param,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { AccesoInternoGuard } from './acceso-interno.guard.js';
import { ErroresAuditoriaFilter, type PeticionConsulta } from './errores.js';
import { ConsultasService } from './consultas.service.js';
import { listado, detalle, estadisticas } from './validacion.js';
@Controller('internal/audit')
@UseGuards(AccesoInternoGuard)
@UseFilters(ErroresAuditoriaFilter)
export class ConsultasController {
  constructor(private readonly consultas: ConsultasService) {}
  @Get('events')
  @Header('Cache-Control', 'no-store')
  listar(@Req() req: PeticionConsulta) {
    return this.consultas.listar(listado(req.originalUrl));
  }
  @Get('events/:eventId')
  @Header('Cache-Control', 'no-store')
  detalle(@Param('eventId') eventId: string, @Req() req: PeticionConsulta) {
    return this.consultas.detalle(detalle(req.originalUrl, eventId));
  }
  @Get('statistics')
  @Header('Cache-Control', 'no-store')
  estadisticas(@Req() req: PeticionConsulta) {
    return this.consultas.estadisticas(estadisticas(req.originalUrl));
  }
}
