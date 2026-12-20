import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Logger,
  Optional,
  UploadedFiles,
  UseInterceptors,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiBadGatewayResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiExtension,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { FilesInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { AUTENTICACION_REAL } from '../auth/autenticacion-real.js';
import {
  AddressDistrict,
  IncidentPriority,
  IncidentStatus,
} from '../generated/prisma/enums.js';
import { CambiarEstadoIncidenciaPipe } from './cambiar-estado-incidencia.pipe.js';
import { CambiarPrioridadIncidenciaPipe } from './cambiar-prioridad-incidencia.pipe.js';
import { AsignarIncidenciaPipe } from './asignar-incidencia.pipe.js';
import { CreateIncidentPipe } from './create-incident.pipe.js';
import { UsuarioIncidenciasActual } from './decorators/usuario-incidencias-actual.decorator.js';
import { AccesoIncidenciasGuard } from './guards/acceso-incidencias.guard.js';
import type {
  CambiarEstadoIncidenciaInput,
  CambiarPrioridadIncidenciaInput,
  CambioAsignacionIncidencia,
  CrearIncidenciaBody,
  Incident,
  OpcionesAsignacion,
  ResumenIncidencia,
} from './incident.js';
import {
  ListarIncidenciasPipe,
  type ConsultaListadoIncidencias,
} from './listar-incidencias.pipe.js';
import { IncidentsService } from './incidents.service.js';
import { ContextoUrbanoService } from './services/contexto-urbano.service.js';
import { FotosIncidenciaService } from './services/fotos-incidencia.service.js';
import {
  validarFotosIncidencia,
  type ArchivoFoto,
} from './validar-fotos-incidencia.js';
import type { RespuestaContextoIncidencia } from './types/contexto-urbano.js';
import type { UsuarioIncidencias } from './types/usuario-incidencias.js';

const esquemaPrioridad = {
  type: 'string',
  enum: Object.values(IncidentPriority),
  description:
    'Prioridad de la incidencia: Baja (low), Media (medium) o Alta (high).',
};

const esquemaResumenContextoUrbano = {
  type: 'object',
  nullable: true,
  description:
    'Resumen persistido del contexto urbano en la ubicación de la incidencia.',
  properties: {
    weather: { type: 'string', nullable: true },
    traffic: { type: 'string', nullable: true },
    mobility: { type: 'string', nullable: true },
    environment: { type: 'string', nullable: true },
    demography: { type: 'integer', nullable: true },
  },
};

const esquemaContextoExterno = {
  type: 'object',
  nullable: true,
  description:
    'Contexto urbano detallado devuelto por context-service cuando está habilitado y disponible.',
};

const incidentSchema = {
  type: 'object',
  required: [
    'id',
    'title',
    'description',
    'civicId',
    'categoryId',
    'category',
    'urbanAssetId',
    'location',
    'images',
    'status',
    'priority',
    'departmentId',
    'teamId',
    'technicianId',
    'createdAt',
  ],
  properties: {
    id: { type: 'string', format: 'uuid' },
    title: { type: 'string' },
    description: { type: 'string', nullable: true },
    civicId: { type: 'string', format: 'uuid' },
    categoryId: { type: 'string', format: 'uuid', nullable: true },
    category: { type: 'string', nullable: true },
    urbanAssetId: { type: 'string', format: 'uuid', nullable: true },
    location: {
      type: 'object',
      required: ['latitude', 'longitude', 'accuracy', 'createdAt', 'address'],
      properties: {
        latitude: { type: 'number' },
        longitude: { type: 'number' },
        accuracy: { type: 'number', nullable: true },
        createdAt: { type: 'string', format: 'date-time' },
        address: {
          type: 'object',
          nullable: true,
          required: ['street', 'zipCode', 'district'],
          properties: {
            street: { type: 'string' },
            zipCode: { type: 'string', pattern: '^[0-9]{5}$' },
            district: { type: 'string', enum: Object.values(AddressDistrict) },
          },
        },
      },
    },
    images: {
      type: 'array',
      maxItems: 8,
      items: {
        type: 'object',
        required: ['id', 'url', 'mimeType', 'createdAt'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          url: {
            type: 'string',
            format: 'uri',
            description: 'URL de lectura temporal.',
          },
          mimeType: {
            type: 'string',
            enum: ['image/jpeg', 'image/png', 'image/webp'],
          },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
    status: { type: 'string', enum: Object.values(IncidentStatus) },
    priority: esquemaPrioridad,
    departmentId: { type: 'string', format: 'uuid', nullable: true },
    teamId: { type: 'string', format: 'uuid', nullable: true },
    technicianId: { type: 'string', format: 'uuid', nullable: true },
    createdAt: { type: 'string', format: 'date-time' },
    urbanContext: esquemaResumenContextoUrbano,
    externalContext: esquemaContextoExterno,
  },
};

@ApiTags('incidents')
@Controller('incidents')
export class IncidentsController {
  private readonly logger = new Logger(IncidentsController.name);

  constructor(
    private readonly incidentsService: IncidentsService,
    private readonly fotosService: FotosIncidenciaService,
    @Optional() private readonly contextoUrbano?: ContextoUrbanoService,
  ) {}

  @Get('assignment-options')
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', ['admin', 'administrative', 'department'])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Consultar departamentos, equipos y técnicos asignables',
  })
  @ApiOkResponse({
    description: 'Catálogos de departamentos, equipos y técnicos asignables.',
  })
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description:
      'Se requiere rol admin, administrative o department autorizado.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  opcionesAsignacion(
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<OpcionesAsignacion> {
    return this.incidentsService.opcionesAsignacion(usuario);
  }

  @Get()
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', [
    'civic',
    'admin',
    'administrative',
    'department',
    'team',
    'technician',
  ])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Consultar todas las incidencias o filtrarlas por ciudadano',
    description:
      'Requiere JWT. Admin y administrative pueden consultar todas las incidencias o filtrar por ciudadano. Los demás roles autorizados solo pueden consultar su propio civicId si tienen perfil ciudadano. No devuelve trazabilidad.',
  })
  @ApiQuery({ name: 'civicId', required: false, type: String, format: 'uuid' })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: Object.values(IncidentStatus),
  })
  @ApiQuery({
    name: 'from',
    required: false,
    type: String,
    description: 'Fecha AAAA-MM-DD desde las 00:00 UTC.',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    type: String,
    description: 'Fecha AAAA-MM-DD hasta el final del día UTC.',
  })
  @ApiQuery({
    name: 'order',
    required: false,
    enum: ['newest', 'oldest'],
    description: 'Por defecto newest.',
  })
  @ApiQuery({
    name: 'priority',
    required: false,
    enum: Object.values(IncidentPriority),
  })
  @ApiQuery({
    name: 'categoryId',
    required: false,
    type: String,
    format: 'uuid',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: Number,
    minimum: 1,
    maximum: 100,
    description: 'Por defecto 10.',
  })
  @ApiQuery({
    name: 'cursor',
    required: false,
    type: String,
    description: 'Cursor opaco devuelto en nextCursor.',
  })
  @ApiOkResponse({
    description:
      'Array de resúmenes, ordenados por createdAt según order. La paginación se comunica mediante cabeceras.',
    headers: {
      Link: {
        description: 'Enlace rel=next a la página siguiente, si existe.',
        schema: { type: 'string' },
      },
      'X-Page': {
        description: 'Índice de página; la primera es 0.',
        schema: { type: 'integer' },
      },
      'X-Limit': {
        description: 'Tamaño de página aplicado.',
        schema: { type: 'integer' },
      },
      'X-Next-Cursor': {
        description:
          'Cursor opaco para continuar; ausente en la última página.',
        schema: { type: 'string' },
      },
    },
    schema: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'id',
          'title',
          'status',
          'createdAt',
          'categoryId',
          'category',
          'urbanAssetId',
          'location',
        ],
        properties: {
          id: { type: 'string', format: 'uuid' },
          title: { type: 'string' },
          status: { type: 'string', enum: Object.values(IncidentStatus) },
          createdAt: { type: 'string', format: 'date-time' },
          categoryId: { type: 'string', format: 'uuid', nullable: true },
          category: { type: 'string', nullable: true },
          urbanAssetId: { type: 'string', format: 'uuid', nullable: true },
          location: {
            type: 'object',
            nullable: true,
            required: ['latitude', 'longitude'],
            properties: {
              latitude: { type: 'number' },
              longitude: { type: 'number' },
            },
          },
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Parámetros inválidos o desconocidos, rango de fechas invertido, limit fuera del rango 1–100 o cursor incompatible.',
  })
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description: 'Rol insuficiente o filtro ciudadano ausente o ajeno.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  listar(
    @Query(new ListarIncidenciasPipe()) consulta: ConsultaListadoIncidencias,
    @Res({ passthrough: true }) response: Response,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<ResumenIncidencia[]> {
    const puedeConsultarGlobal =
      usuario.role === 'admin' || usuario.role === 'administrative';
    if (
      !puedeConsultarGlobal &&
      (usuario.ciudadanoId === null || consulta.civicId !== usuario.ciudadanoId)
    ) {
      throw new ForbiddenException(
        'El ciudadano solo puede consultar sus incidencias',
      );
    }
    const { limit, cursor, civicId, ...filtros } = consulta;
    return this.incidentsService
      .listarPagina(limit, cursor, civicId, filtros)
      .then((pagina) => {
        response.setHeader('X-Page', String(pagina.pagina));
        response.setHeader('X-Limit', String(pagina.limit));
        if (pagina.nextCursor) {
          response.setHeader('X-Next-Cursor', pagina.nextCursor);
          const parametros = new URLSearchParams({
            limit: String(pagina.limit),
            cursor: pagina.nextCursor,
          });
          if (consulta.civicId) parametros.set('civicId', consulta.civicId);
          for (const [clave, valor] of Object.entries(filtros)) {
            if (valor) parametros.set(clave, valor);
          }
          response.setHeader(
            'Link',
            `</incidents?${parametros.toString()}>; rel="next"`,
          );
        }
        return pagina.items;
      });
  }

  @Post()
  @ApiExtension('x-autenticacion-real', true)
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description:
      'El rol actual o la vinculación ciudadana no permite la operación.',
  })
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', ['civic'])
  @ApiOperation({
    summary: 'Crear una incidencia del ciudadano autenticado',
    description:
      'Acepta exclusivamente JSON. El propietario procede de la identidad autenticada; civicId e imágenes se rechazan en el cuerpo. Si no se envía address, se intenta resolver la dirección desde las coordenadas mediante geocodificación inversa best-effort. Incidencia y ubicación se guardan atómicamente en PostgreSQL.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'latitude', 'longitude'],
      properties: {
        title: { type: 'string', minLength: 4, maxLength: 35 },
        description: { type: 'string' },
        categoryId: { type: 'string', format: 'uuid' },
        category: { type: 'string' },
        latitude: { type: 'number', minimum: -90, maximum: 90 },
        longitude: { type: 'number', minimum: -180, maximum: 180 },
        accuracy: { type: 'number', minimum: 0 },
        urbanAssetId: { type: 'string', format: 'uuid' },
        address: {
          type: 'object',
          additionalProperties: false,
          required: ['street', 'zipCode', 'district'],
          properties: {
            street: { type: 'string', minLength: 1 },
            zipCode: { type: 'string', pattern: '^[0-9]{5}$' },
            district: { type: 'string', enum: Object.values(AddressDistrict) },
          },
        },
      },
    },
  })
  @ApiCreatedResponse({
    description:
      'Incidencia y ubicación persistidas en PostgreSQL; location.address puede ser null si no se resolvió. images comienza vacío; las fotos se añaden después.',
    schema: incidentSchema,
    headers: {
      Location: {
        description: 'Ruta de la incidencia creada.',
        schema: { type: 'string' },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Cuerpo JSON inválido, campo desconocido, coordenada fuera de rango o UUID mal formado.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  async create(
    @Body(new CreateIncidentPipe()) input: CrearIncidenciaBody,
    @Res({ passthrough: true }) response: Response,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<Incident> {
    if (!usuario.ciudadanoId) {
      throw new ForbiddenException('Se requiere un ciudadano vinculado');
    }
    const incident = await this.incidentsService.create(
      {
        ...input,
        civicId: usuario.ciudadanoId,
      },
      usuario,
    );
    response.setHeader('Location', `/incidents/${incident.id}`);
    return this.contextoUrbano
      ? this.contextoUrbano.registrarEnIncidencia(incident)
      : incident;
  }

  @Post(':id/images')
  @ApiExtension('x-autenticacion-real', true)
  @SetMetadata(AUTENTICACION_REAL, true)
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', ['civic'])
  @UseInterceptors(
    FilesInterceptor('images', 8, {
      limits: { fileSize: 5 * 1024 * 1024, files: 8, fields: 0, parts: 8 },
    }),
  )
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Añadir fotos a una incidencia propia' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      'UUID v4 de la tanda. Reutilizarlo al reintentar la misma subida.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['images'],
      properties: {
        images: {
          type: 'array',
          minItems: 1,
          maxItems: 8,
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiCreatedResponse({
    description: 'Lista completa de fotos con URL temporales de lectura.',
  })
  @ApiBadRequestResponse({
    description:
      'Archivo ausente o inválido, o clave de idempotencia inválida.',
  })
  @ApiUnauthorizedResponse({ description: 'JWT inválido o ausente.' })
  @ApiForbiddenResponse({
    description: 'El usuario no es ciudadano vinculado.',
  })
  @ApiNotFoundResponse({ description: 'La incidencia no existe o es ajena.' })
  @ApiConflictResponse({ description: 'La incidencia ya tiene ocho fotos.' })
  @ApiBadGatewayResponse({ description: 'S3 no está disponible.' })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL o la configuración S3 no está disponible.',
  })
  subirFotos(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UploadedFiles() archivos: ArchivoFoto[],
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
    @Headers('idempotency-key') claveIdempotencia?: string,
  ) {
    if (!usuario.ciudadanoId)
      throw new ForbiddenException('Se requiere un ciudadano vinculado');
    if (
      claveIdempotencia !== undefined &&
      (typeof claveIdempotencia !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          claveIdempotencia,
        ))
    ) {
      throw new BadRequestException('Idempotency-Key debe ser un UUID v4.');
    }
    return this.fotosService.subir(
      id,
      usuario,
      validarFotosIncidencia(archivos ?? []),
      claveIdempotencia?.toLowerCase(),
    );
  }

  @Patch(':id/status')
  @ApiExtension('x-autenticacion-real', true)
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description:
      'El rol actual o la vinculación ciudadana no permite la operación.',
  })
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', [
    'admin',
    'administrative',
    'department',
    'team',
    'technician',
  ])
  @ApiOperation({
    summary: 'Cambiar el estado de una incidencia con motivo',
    description:
      'Aplica la matriz de transiciones y el ámbito del departamento o técnico asignado. El actor procede del token y el cambio se persiste con su historial.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['status', 'cause'],
      properties: {
        status: {
          type: 'string',
          enum: [
            'validated',
            'rejected',
            'in_progress',
            'resolved',
            'reopened',
            'closed',
          ],
        },
        cause: { type: 'string', minLength: 1 },
      },
    },
  })
  @ApiOkResponse({ schema: incidentSchema })
  @ApiBadRequestResponse({ description: 'UUID o cuerpo inválido.' })
  @ApiNotFoundResponse({ description: 'La incidencia no existe.' })
  @ApiConflictResponse({
    description: 'La transición no está permitida o la incidencia cambió.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  async cambiarEstado(
    @Param('id', new ParseUUIDPipe()) idIncidencia: string,
    @Body(new CambiarEstadoIncidenciaPipe())
    entrada: CambiarEstadoIncidenciaInput,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<Incident> {
    const incidencia = await this.incidentsService.cambiarEstado(
      idIncidencia,
      entrada,
      usuario,
    );
    return this.responderConFotos(incidencia);
  }

  @Patch(':id/priority')
  @ApiExtension('x-autenticacion-real', true)
  @SetMetadata(AUTENTICACION_REAL, true)
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description:
      'El rol actual o la vinculación ciudadana no permite la operación.',
  })
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', ['admin', 'administrative'])
  @ApiOperation({
    summary: 'Asignar prioridad manual con motivo',
    description:
      'Solo admin o administrative actuales y sobre incidencias validadas. El actor procede de la identidad autenticada y el cambio se persiste atómicamente con su historial.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['priority', 'cause'],
      properties: {
        priority: esquemaPrioridad,
        cause: { type: 'string', minLength: 1 },
      },
    },
  })
  @ApiOkResponse({ schema: incidentSchema })
  @ApiBadRequestResponse({ description: 'UUID, prioridad o cuerpo inválido.' })
  @ApiNotFoundResponse({ description: 'La incidencia no existe.' })
  @ApiConflictResponse({
    description: 'Solo se admite prioridad en incidencias validadas.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  async cambiarPrioridad(
    @Param('id', new ParseUUIDPipe()) idIncidencia: string,
    @Body(new CambiarPrioridadIncidenciaPipe())
    entrada: CambiarPrioridadIncidenciaInput,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<Incident> {
    const incidencia = await this.incidentsService.cambiarPrioridad(
      idIncidencia,
      entrada,
      usuario,
    );
    return this.responderConFotos(incidencia);
  }

  @Patch(':id/assignment')
  @ApiExtension('x-autenticacion-real', true)
  @SetMetadata(AUTENTICACION_REAL, true)
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', ['admin', 'administrative', 'department'])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Asignar departamento, equipo y técnico a una incidencia',
  })
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      anyOf: [
        { required: ['departmentId'] },
        { required: ['teamId'] },
        { required: ['technicianId'] },
      ],
      properties: {
        cause: { type: 'string', description: 'Comentarios adicionales' },
        departmentId: { type: 'string', format: 'uuid', nullable: true },
        teamId: { type: 'string', format: 'uuid', nullable: true },
        technicianId: { type: 'string', format: 'uuid', nullable: true },
      },
    },
  })
  @ApiOkResponse({ schema: incidentSchema })
  @ApiBadRequestResponse({
    description: 'UUID, cuerpo o ID de catálogo inválido.',
  })
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description:
      'Se requiere rol admin, administrative o department autorizado.',
  })
  @ApiNotFoundResponse({ description: 'La incidencia no existe.' })
  @ApiConflictResponse({
    description: 'Estado, jerarquía o versión de asignación incompatible.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  async asignar(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new AsignarIncidenciaPipe()) cambio: CambioAsignacionIncidencia,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<Incident> {
    const incidencia = await this.incidentsService.asignar(id, cambio, usuario);
    return this.responderConFotos(incidencia);
  }

  @Get(':id/assignments')
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', [
    'admin',
    'administrative',
    'department',
    'team',
    'technician',
  ])
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Consultar el historial de asignaciones' })
  consultarAsignaciones(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ) {
    return this.incidentsService.consultarCambiosAsignacion(id, usuario);
  }

  @Get(':id/context')
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', [
    'civic',
    'admin',
    'administrative',
    'department',
    'team',
    'technician',
  ])
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Consultar el contexto urbano de una incidencia',
    description:
      'Devuelve el resumen persistido y el contexto urbano en vivo desde context-service cuando está habilitado y disponible.',
  })
  @ApiQuery({
    name: 'radius',
    required: false,
    type: Number,
    minimum: 10,
    maximum: 2000,
    description: 'Radio de búsqueda en metros (10 a 2000).',
  })
  @ApiOkResponse({
    description: 'Contexto urbano disponible para la incidencia.',
    schema: {
      type: 'object',
      required: ['incidentId', 'urbanContext', 'externalContext', 'available'],
      properties: {
        incidentId: { type: 'string', format: 'uuid' },
        urbanContext: esquemaResumenContextoUrbano,
        externalContext: esquemaContextoExterno,
        available: { type: 'boolean' },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'El identificador no es un UUID o radius está fuera de rango.',
  })
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description:
      'El rol actual o la vinculación ciudadana no permite la operación.',
  })
  @ApiNotFoundResponse({
    description: 'La incidencia no existe o no pertenece al ciudadano.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  async consultarContexto(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
    @Query('radius') radiusParam?: string,
  ): Promise<RespuestaContextoIncidencia> {
    const radius = this.parsearRadioContexto(radiusParam);
    const incidencia = await this.incidentsService.findOne(id, usuario);
    if (!this.contextoUrbano) {
      return {
        incidentId: id,
        urbanContext: null,
        externalContext: null,
        available: false,
      };
    }
    return this.contextoUrbano.consultarParaIncidencia(incidencia, radius);
  }

  private parsearRadioContexto(valor?: string): number | undefined {
    if (valor === undefined) {
      return undefined;
    }
    const limpio = valor.trim();
    if (!/^\d+$/.test(limpio)) {
      throw new BadRequestException(
        'El parámetro radius debe ser un entero entre 10 y 2000.',
      );
    }
    const numero = Number(limpio);
    if (!Number.isInteger(numero) || numero < 10 || numero > 2000) {
      throw new BadRequestException(
        'El parámetro radius debe ser un entero entre 10 y 2000.',
      );
    }
    return numero;
  }

  private async responderConFotos(incidencia: Incident): Promise<Incident> {
    try {
      return await this.fotosService.agregarA(incidencia);
    } catch (error) {
      const motivo = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `No se pudieron adjuntar las fotos de la incidencia ${incidencia.id}: ${motivo}`,
      );
      return { ...incidencia, images: [] };
    }
  }

  @Get(':id')
  @ApiBearerAuth()
  @ApiUnauthorizedResponse({
    description: 'JWT inválido o usuario inexistente.',
  })
  @ApiForbiddenResponse({
    description:
      'El rol actual o la vinculación ciudadana no permite la operación.',
  })
  @UseGuards(JwtAuthGuard, AccesoIncidenciasGuard)
  @SetMetadata('rolesIncidencias', [
    'civic',
    'admin',
    'administrative',
    'department',
    'team',
    'technician',
  ])
  @ApiOperation({
    summary: 'Consultar una incidencia por identificador',
    description:
      'Cada operador consulta incidencias de su ámbito. Un ciudadano puede consultar las suyas; una ajena responde 404 para no revelar su existencia.',
  })
  @ApiOkResponse({ schema: incidentSchema })
  @ApiBadRequestResponse({ description: 'El identificador no es un UUID.' })
  @ApiNotFoundResponse({
    description: 'La incidencia no existe o no pertenece al ciudadano.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL no está disponible.',
  })
  async findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @UsuarioIncidenciasActual() usuario: UsuarioIncidencias,
  ): Promise<Incident> {
    const conFotos = await this.fotosService.agregarA(
      await this.incidentsService.findOne(id, usuario),
    );
    return this.contextoUrbano
      ? this.contextoUrbano.enriquecerDetalle(conFotos)
      : conFotos;
  }
}
