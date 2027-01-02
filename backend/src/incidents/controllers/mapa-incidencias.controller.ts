import {
  Controller,
  Get,
  Query,
  Res,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  ListarIncidenciasPipe,
  type ConsultaListadoIncidencias,
} from '../listar-incidencias.pipe.js';
import { JwtAuthGuard } from '../../auth/jwt-auth.guard.js';
import { UsuarioIncidenciasActual } from '../decorators/usuario-incidencias-actual.decorator.js';
import { AccesoIncidenciasGuard } from '../guards/acceso-incidencias.guard.js';
import { MapaIncidenciasPipe } from '../pipes/mapa-incidencias.pipe.js';
import { MapaIncidenciasService } from '../services/mapa-incidencias.service.js';
import type { ConsultaMapaIncidencias } from '../types/mapa-incidencias.js';
import type { UsuarioIncidencias } from '../types/usuario-incidencias.js';

@ApiTags('incidents')
@ApiBearerAuth()
@Controller('incidents')
export class MapaIncidenciasController {
  constructor(private readonly mapa: MapaIncidenciasService) {}

  @Get('worklist')
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', ['department', 'team', 'technician'])
  @ApiOperation({
    summary:
      'Listado operativo paginado: pendientes primero, prioridad descendente',
  })
  async trabajo(
    @Query(new ListarIncidenciasPipe()) consulta: ConsultaListadoIncidencias,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
    @Res({ passthrough: true }) response: Response,
  ) {
    const pagina = await this.mapa.consultarTrabajo(consulta, usuario);
    if (pagina.nextCursor)
      response.setHeader('X-Next-Cursor', pagina.nextCursor);
    return pagina.items;
  }

  @Get('map')
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', [
    'admin',
    'administrative',
    'analyst',
    'department',
    'team',
    'technician',
    'civic',
  ])
  @ApiOperation({
    summary:
      'Consultar el mapa por ventana visible y ámbito municipal o ciudadano',
    description:
      'Un ciudadano vinculado puede consultar incidencias de cualquier autor. Los roles municipales conservan su ámbito. No habilita detalle, fotos ni escritura ajenos.',
  })
  @ApiQuery({ name: 'bbox', required: true, example: '-4.5,36.6,-4.3,36.8' })
  @ApiQuery({
    name: 'zoom',
    required: true,
    type: Number,
    minimum: 0,
    maximum: 22,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 1000,
  })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({
    name: 'statuses',
    required: false,
    type: String,
    example: 'reported,validated,rejected,assigned,in_progress,reopened',
    description:
      'CSV de 1 a 8 estados válidos únicos. Incompatible con status. Se filtra antes de agrupar.',
  })
  @ApiQuery({
    name: 'priority',
    required: false,
    enum: ['low', 'medium', 'high'],
  })
  @ApiQuery({ name: 'categoryId', required: false, type: String })
  @ApiQuery({
    name: 'categoryIds',
    required: false,
    type: String,
    description:
      'CSV de 1 a 100 UUID únicos, normalizados a minúsculas. Incompatible con categoryId.',
  })
  @ApiQuery({ name: 'from', required: false, example: '2026-11-01' })
  @ApiQuery({
    name: 'since',
    required: false,
    type: String,
    example: '2026-11-27T15:30:00.000Z',
    description:
      'Instante ISO UTC canónico con milisegundos, inclusivo. Incompatible con from. Si se envía to, debe ser anterior al inicio UTC del día siguiente a to.',
  })
  @ApiQuery({ name: 'to', required: false, example: '2026-11-30' })
  @ApiResponse({
    status: 200,
    description:
      'mode, items, limit y truncated. Clusters con zoom < 16; puntos con zoom >= 16.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Parámetros inválidos, desconocidos o pares excluyentes: status/statuses, categoryId/categoryIds y from/since.',
  })
  @ApiResponse({
    status: 401,
    description: 'JWT ausente o inválido, o usuario inactivo.',
  })
  @ApiResponse({
    status: 403,
    description: 'Ciudadano sin perfil vinculado o ámbito municipal inactivo.',
  })
  @ApiResponse({
    status: 503,
    description: 'Consulta geográfica no disponible.',
  })
  consultar(
    @Query(new MapaIncidenciasPipe()) consulta: ConsultaMapaIncidencias,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ) {
    return this.mapa.consultar(consulta, usuario);
  }
}
