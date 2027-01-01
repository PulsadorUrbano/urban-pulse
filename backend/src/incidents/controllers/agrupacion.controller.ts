import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiExtension,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AUTENTICACION_REAL } from '../../auth/autenticacion-real.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { UsuarioIncidenciasActual } from '../decorators/usuario-incidencias-actual.decorator.js';
import { AccesoIncidenciasGuard } from '../guards/acceso-incidencias.guard.js';
import {
  ConsultaHijasPipe,
  SepararIncidenciaPipe,
  UnirIncidenciasPipe,
} from '../pipes/agrupacion.pipe.js';
import { AgrupacionService } from '../services/agrupacion.service.js';
import type {
  ConsultaHijas,
  PaginaHijas,
  ResultadoAgrupacion,
  SepararIncidenciaInput,
  UnirIncidenciasInput,
} from '../types/agrupacion.js';
import type { UsuarioIncidencias } from '../types/usuario-incidencias.js';

const version = { type: 'integer', minimum: 0 } as const;
const motivo = { type: 'string', minLength: 1, maxLength: 1000 } as const;

@ApiTags('incidents')
@ApiBearerAuth()
@ApiResponse({
  status: 400,
  description: 'UUID, parámetros o cuerpo no válidos.',
})
@ApiResponse({ status: 401, description: 'JWT ausente o inválido.' })
@ApiResponse({ status: 403, description: 'Rol sin permiso.' })
@ApiResponse({
  status: 404,
  description: 'La incidencia no existe o está fuera de su ámbito.',
})
@Controller('incidents')
@UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
export class AgrupacionController {
  constructor(private readonly agrupacion: AgrupacionService) {}

  @Get(':id/children')
  @SetMetadata('rolesIncidencias', [
    'admin',
    'administrative',
    'department',
    'team',
    'technician',
  ])
  @ApiOperation({ summary: 'Consultar las hijas de una incidencia principal' })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
  })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiResponse({ status: 200, description: 'items, limit y nextCursor.' })
  listarHijas(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ConsultaHijasPipe()) consulta: ConsultaHijas,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<PaginaHijas> {
    return this.agrupacion.listarHijas(id, consulta, usuario);
  }

  @Post(':id/merge')
  @HttpCode(200)
  @ApiExtension('x-autenticacion-real', true)
  @SetMetadata(AUTENTICACION_REAL, true)
  @SetMetadata('rolesIncidencias', ['admin', 'administrative'])
  @ApiOperation({
    summary: 'Unir una incidencia a una principal',
    description:
      'La hija se pone al día con la principal y sigue sus cambios. Repetir una unión ya hecha no cambia nada.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: [
        'childId',
        'expectedVersion',
        'expectedChildVersion',
        'reason',
      ],
      properties: {
        childId: { type: 'string', format: 'uuid' },
        expectedVersion: version,
        expectedChildVersion: version,
        reason: motivo,
      },
    },
  })
  @ApiResponse({ status: 200, description: 'principal y child actualizadas.' })
  @ApiResponse({
    status: 409,
    description: 'Unión no permitida o datos desactualizados.',
  })
  @ApiResponse({
    status: 503,
    description: 'Agrupación desactivada o PostgreSQL no disponible.',
  })
  unir(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new UnirIncidenciasPipe()) entrada: UnirIncidenciasInput,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<ResultadoAgrupacion> {
    return this.agrupacion.unir(id, entrada, usuario);
  }

  @Post(':id/children/:childId/split')
  @HttpCode(200)
  @ApiExtension('x-autenticacion-real', true)
  @SetMetadata(AUTENTICACION_REAL, true)
  @SetMetadata('rolesIncidencias', ['admin', 'administrative'])
  @ApiOperation({
    summary: 'Separar una hija de su principal',
    description:
      'La hija conserva el estado, la prioridad y la asignación que tenga.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['expectedChildVersion', 'reason'],
      properties: { expectedChildVersion: version, reason: motivo },
    },
  })
  @ApiResponse({ status: 200, description: 'principal y child actualizadas.' })
  @ApiResponse({
    status: 409,
    description: 'La hija ya no pertenece a la principal o ha cambiado.',
  })
  @ApiResponse({
    status: 503,
    description: 'Agrupación desactivada o PostgreSQL no disponible.',
  })
  separar(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('childId', new ParseUUIDPipe()) idHija: string,
    @Body(new SepararIncidenciaPipe()) entrada: SepararIncidenciaInput,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<ResultadoAgrupacion> {
    return this.agrupacion.separar(id, idHija, entrada, usuario);
  }
}
