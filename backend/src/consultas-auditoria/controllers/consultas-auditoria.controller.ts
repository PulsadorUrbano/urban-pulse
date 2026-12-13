import { Controller, Get, Header, Param, Req, SetMetadata, UseFilters, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiExtension, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { AUTENTICACION_REAL } from '../../auth/autenticacion-real.js';
import { AccesoAuditoriaGuard } from '../acceso-auditoria.guard.js';
import { ClienteAuditoriaService } from '../cliente-auditoria.service.js';
import { correlacion, ErroresAuditoriaFilter, type PeticionConsulta } from '../errores.js';

@Controller('audit')
@ApiTags('Auditoría')
@ApiBearerAuth()
@UseFilters(ErroresAuditoriaFilter)
@UseGuards(JwtAuthGuard, AccesoAuditoriaGuard)
export class ConsultasAuditoriaController {
  constructor(private readonly cliente: ClienteAuditoriaService) {}
  @Get('events')
  @Header('Cache-Control', 'no-store')
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiExtension('x-autenticacion-real', true)
  @ApiOperation({ summary: 'Historial de auditoría para admin y auditor activos' })
  listar(@Req() peticion: PeticionConsulta) { return this.cliente.consultar('events', new URL(peticion.originalUrl, 'http://local').searchParams, correlacion(peticion)); }

  @Get('events/:eventId')
  @Header('Cache-Control', 'no-store')
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiExtension('x-autenticacion-real', true)
  @ApiOperation({ summary: 'Detalle original de un evento de auditoría' })
  detalle(@Param('eventId') eventId: string, @Req() peticion: PeticionConsulta) { return this.cliente.consultar('events/' + encodeURIComponent(eventId), new URL(peticion.originalUrl, 'http://local').searchParams, correlacion(peticion)); }

  @Get('statistics')
  @Header('Cache-Control', 'no-store')
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiExtension('x-autenticacion-real', true)
  @ApiOperation({ summary: 'Indicadores de actividad con filtros comunes UTC' })
  estadisticas(@Req() peticion: PeticionConsulta) { return this.cliente.consultar('statistics', new URL(peticion.originalUrl, 'http://local').searchParams, correlacion(peticion)); }
}
