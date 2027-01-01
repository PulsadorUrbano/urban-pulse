import { Controller, Get, Query, SetMetadata, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { AccesoIncidenciasGuard } from '../guards/acceso-incidencias.guard.js';
import { CandidatosDuplicadosPipe } from '../pipes/candidatos-duplicados.pipe.js';
import { CandidatosDuplicadosService } from '../services/candidatos-duplicados.service.js';
import type {
  ConsultaCandidatos,
  PaginaCandidatos,
} from '../types/candidatos-duplicados.js';

@ApiTags('incidents')
@ApiBearerAuth()
@Controller('incidents')
export class CandidatosDuplicadosController {
  constructor(private readonly candidatos: CandidatosDuplicadosService) {}

  @Get('duplicate-candidates')
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', ['admin', 'administrative'])
  @ApiOperation({
    summary:
      'Consultar parejas de incidencias que podrían ser el mismo problema',
    description:
      'Solo lectura: no une incidencias. La puntuación ordena las sugerencias y no es una probabilidad.',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
  })
  @ApiQuery({ name: 'incidentId', required: false, type: String })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiResponse({ status: 200, description: 'items, limit y nextCursor.' })
  @ApiResponse({ status: 400, description: 'Parámetros no válidos.' })
  @ApiResponse({ status: 401, description: 'JWT ausente o inválido.' })
  @ApiResponse({
    status: 403,
    description: 'Se requiere rol admin o administrative.',
  })
  @ApiResponse({ status: 503, description: 'Consulta no disponible.' })
  consultar(
    @Query(new CandidatosDuplicadosPipe()) consulta: ConsultaCandidatos,
  ): Promise<PaginaCandidatos> {
    return this.candidatos.consultar(consulta);
  }
}
