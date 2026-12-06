import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  CONTEXT_QUERY_DEFAULTS,
  type ContextResponse,
  type SourcesResponse,
} from '../contracts/context-api.contracts.js';
import { parseAndValidateContextQuery } from './context-query.validator.js';
import { ContextService } from './context.service.js';
import {
  ContextResponseDto,
  SourcesResponseDto,
} from './dto/context-response.dto.js';

@ApiTags('Contexto')
@Controller('v1')
export class ContextController {
  constructor(private readonly contextService: ContextService) {}

  @Get('context')
  @ApiOperation({
    summary: 'Contexto urbano y meteorologico para unas coordenadas de Malaga',
    description:
      'Agrega barrio, poblacion, meteorologia AEMET, cortes de trafico y elementos urbanos cercanos para una ubicacion dentro del termino municipal de Malaga.',
  })
  @ApiQuery({
    name: 'lat',
    required: true,
    type: Number,
    description: 'Latitud WGS84 en grados decimales (entre -90 y 90).',
    example: 36.7213,
  })
  @ApiQuery({
    name: 'lon',
    required: true,
    type: Number,
    description: 'Longitud WGS84 en grados decimales (entre -180 y 180).',
    example: -4.4214,
  })
  @ApiQuery({
    name: 'at',
    required: false,
    type: String,
    description:
      'Instante temporal de consulta en formato ISO-8601. Por defecto se utiliza el momento actual.',
    example: '2026-12-06T10:00:00.000Z',
  })
  @ApiQuery({
    name: 'radius',
    required: false,
    type: Number,
    description: `Radio de busqueda espacial en metros (entre ${CONTEXT_QUERY_DEFAULTS.MIN_RADIUS_METERS} y ${CONTEXT_QUERY_DEFAULTS.MAX_RADIUS_METERS}; por defecto ${CONTEXT_QUERY_DEFAULTS.DEFAULT_RADIUS_METERS}).`,
    example: CONTEXT_QUERY_DEFAULTS.DEFAULT_RADIUS_METERS,
  })
  @ApiOkResponse({
    description:
      'Contexto urbano y meteorologico resuelto correctamente para la ubicacion solicitada.',
    type: ContextResponseDto,
  })
  @ApiBadRequestResponse({
    description:
      'Parametros de consulta invalidos o coordenadas fuera del termino municipal de Malaga.',
  })
  async getContext(
    @Query('lat') lat?: string,
    @Query('lon') lon?: string,
    @Query('at') at?: string,
    @Query('radius') radius?: string,
  ): Promise<ContextResponse> {
    const validated = parseAndValidateContextQuery({ lat, lon, at, radius });
    return this.contextService.getContext(validated);
  }

  @Get('sources')
  @ApiOperation({
    summary: 'Estado y frescura de las fuentes de datos',
    description:
      'Devuelve el catalogo de fuentes de datos configuradas con su estado de frescura, atribucion, licencia y resumen de la ultima ejecucion de ingesta.',
  })
  @ApiOkResponse({
    description: 'Estado operativo de todas las fuentes de datos.',
    type: SourcesResponseDto,
  })
  async getSources(): Promise<SourcesResponse> {
    return this.contextService.getSources();
  }
}
