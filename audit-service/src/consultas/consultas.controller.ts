import { Controller, Get, Header, ServiceUnavailableException, UseFilters, UseGuards } from '@nestjs/common';
import { AccesoInternoGuard } from './acceso-interno.guard.js';
import { ErroresAuditoriaFilter } from './errores.js';
@Controller('internal/audit')
@UseGuards(AccesoInternoGuard)
@UseFilters(ErroresAuditoriaFilter)
export class ConsultasController {
  @Get('events') @Header('Cache-Control', 'no-store')
  listar(): never { throw new ServiceUnavailableException(); }
  @Get('events/:eventId') @Header('Cache-Control', 'no-store')
  detalle(): never { throw new ServiceUnavailableException(); }
  @Get('statistics') @Header('Cache-Control', 'no-store')
  estadisticas(): never { throw new ServiceUnavailableException(); }
}
