import {
  Controller,
  Get,
  Header,
  Param,
  Req,
  SetMetadata,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtension,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { AUTENTICACION_REAL } from '../../auth/autenticacion-real.js';
import { AccesoAuditoriaGuard } from '../acceso-auditoria.guard.js';
import { ClienteAuditoriaService } from '../cliente-auditoria.service.js';
import {
  correlacion,
  ErroresAuditoriaFilter,
  type PeticionConsulta,
} from '../errores.js';
import { listado, detalle, estadisticas, aParametros } from '../validacion.js';
import { DocumentarConsulta } from '../openapi.js';

@Controller('audit')
@ApiTags('Auditoría')
@ApiBearerAuth()
@UseFilters(ErroresAuditoriaFilter)
@UseGuards(JwtAuthGuard, AccesoAuditoriaGuard)
export class ConsultasAuditoriaController {
  constructor(private readonly cliente: ClienteAuditoriaService) {}
  @Get('events')
  @DocumentarConsulta('listado')
  @Header('Cache-Control', 'no-store')
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiExtension('x-autenticacion-real', true)
  @ApiOperation({
    summary: 'Historial de auditoría para admin y auditor activos',
  })
  listar(@Req() peticion: PeticionConsulta) {
    return this.cliente.consultar(
      'events',
      aParametros(listado(peticion.originalUrl)),
      correlacion(peticion),
    );
  }

  @Get('events/:eventId')
  @DocumentarConsulta('detalle')
  @Header('Cache-Control', 'no-store')
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiExtension('x-autenticacion-real', true)
  @ApiOperation({ summary: 'Detalle original de un evento de auditoría' })
  detalle(
    @Param('eventId') eventId: string,
    @Req() peticion: PeticionConsulta,
  ) {
    return this.cliente.consultar(
      'events/' + detalle(peticion.originalUrl, eventId),
      new URLSearchParams(),
      correlacion(peticion),
    );
  }

  @Get('statistics')
  @DocumentarConsulta('estadisticas')
  @Header('Cache-Control', 'no-store')
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiExtension('x-autenticacion-real', true)
  @ApiOperation({ summary: 'Indicadores de actividad con filtros comunes UTC' })
  estadisticas(@Req() peticion: PeticionConsulta) {
    return this.cliente.consultar(
      'statistics',
      aParametros(estadisticas(peticion.originalUrl)),
      correlacion(peticion),
    );
  }
}
