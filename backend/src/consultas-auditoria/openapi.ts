import { applyDecorators } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiQuery,
  ApiParam,
  ApiResponse,
  ApiHeader,
} from '@nestjs/swagger';
import type { SchemaObject } from '@nestjs/swagger';
import { ACCIONES } from './validacion.js';
const uuid: SchemaObject = { type: 'string', format: 'uuid' };
const instante: SchemaObject = {
  type: 'string',
  format: 'date-time',
  example: '2026-12-13T10:00:00.000Z',
};
const entero: SchemaObject = {
  type: 'integer',
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
};
const actor: SchemaObject = {
  oneOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'id', 'role'],
      properties: {
        type: { type: 'string', enum: ['user'] },
        id: uuid,
        role: {
          type: 'string',
          enum: [
            'civic',
            'admin',
            'administrative',
            'department',
            'team',
            'technician',
            'analyst',
          ],
        },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'id'],
      properties: {
        type: { type: 'string', enum: ['service'] },
        id: { type: 'string', enum: ['backend.priority'] },
      },
    },
  ],
};
const resumen: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  required: [
    'eventId',
    'incidentId',
    'incidentVersion',
    'action',
    'actor',
    'occurredAt',
    'receivedAt',
  ],
  properties: {
    eventId: uuid,
    incidentId: uuid,
    incidentVersion: { ...entero, minimum: 1 },
    action: { type: 'string', enum: [...ACCIONES] },
    actor,
    occurredAt: instante,
    receivedAt: instante,
  },
};
const cobertura = {
  coverageStartedAt: {
    ...instante,
    nullable: true,
    description:
      'Activación global confirmada o null si se desconoce; no inferida de filas.',
  },
  consistency: { type: 'string' as const, enum: ['eventual'] },
};
const valorCambio: SchemaObject = {
  nullable: true,
  oneOf: [
    { type: 'string' },
    { type: 'array', maxItems: 8, uniqueItems: true, items: uuid },
  ],
};
const parCambio: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  required: ['before', 'after'],
  properties: { before: valorCambio, after: valorCambio },
};
const cambios = (campos: string[]): SchemaObject => ({
  type: 'object',
  additionalProperties: false,
  required: campos,
  properties: Object.fromEntries(campos.map((campo) => [campo, parCambio])),
});
const detalle: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  required: [
    ...resumen.required!,
    'schemaVersion',
    'correlationId',
    'reason',
    'changes',
  ],
  properties: {
    ...resumen.properties,
    schemaVersion: { type: 'integer', enum: [1] },
    correlationId: uuid,
    reason: {
      type: 'object',
      nullable: true,
      additionalProperties: false,
      required: ['text', 'truncated'],
      properties: {
        text: { type: 'string', minLength: 1, maxLength: 1000 },
        truncated: { type: 'boolean' },
      },
    },
    changes: {
      description:
        'Campos exactos según action y contrato v1. Asignación admite status solo si cambió.',
      oneOf: [
        cambios([
          'status',
          'priority',
          'categoryId',
          'urbanAssetId',
          'departmentId',
          'teamId',
          'technicianId',
        ]),
        cambios(['status']),
        cambios(['priority']),
        cambios(['departmentId', 'teamId', 'technicianId']),
        cambios(['departmentId', 'teamId', 'technicianId', 'status']),
        cambios(['imageIds']),
      ],
    },
  },
};
const listado: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'limit', 'nextCursor', ...Object.keys(cobertura)],
  properties: {
    items: { type: 'array', maxItems: 100, items: resumen },
    limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
    nextCursor: {
      type: 'string',
      nullable: true,
      maxLength: 4096,
      description:
        'Cursor AES-GCM ligado a filtros, permite cambiar limit. Entregas tardías pueden requerir refrescar desde primera página; no hay instantánea entre páginas.',
    },
    ...cobertura,
  },
};
const estadisticas: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  required: [
    'total',
    'byAction',
    'series',
    'from',
    'to',
    'granularity',
    ...Object.keys(cobertura),
  ],
  properties: {
    total: entero,
    byAction: {
      type: 'array',
      minItems: 5,
      maxItems: 5,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'count'],
        properties: {
          action: { type: 'string', enum: [...ACCIONES] },
          count: entero,
        },
      },
    },
    series: {
      type: 'array',
      minItems: 1,
      maxItems: 366,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['start', 'end', 'count'],
        properties: {
          start: instante,
          end: {
            type: 'string',
            description:
              'Fin UTC exclusivo; ISO extendido +010000 solo en límite posterior a 9999-12-31.',
          },
          count: entero,
        },
      },
    },
    from: { type: 'string', format: 'date' },
    to: { type: 'string', format: 'date' },
    granularity: { type: 'string', enum: ['day', 'week', 'month'] },
    ...cobertura,
  },
};
export function DocumentarConsulta(
  tipo: 'listado' | 'detalle' | 'estadisticas',
) {
  const decoradores = [
    ApiOkResponse({
      description:
        tipo === 'estadisticas'
          ? 'Vista consistente; cinco acciones y períodos con ceros, sumas coherentes.'
          : 'Contrato de lectura de auditoría.',
      schema:
        tipo === 'listado'
          ? listado
          : tipo === 'detalle'
            ? detalle
            : estadisticas,
      headers: {
        'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
      },
    }),
    ApiHeader({
      name: 'Authorization',
      required: true,
      description:
        'Bearer JWT real; rol admin/auditor actual y usuario activo, también con DEV_MODE.',
    }),
  ];
  for (const [status, code, description] of [
    [400, 'AUDIT_INVALID_QUERY', 'Entrada, filtros o cursor inválidos.'],
    [401, 'AUDIT_UNAUTHENTICATED', 'JWT inválido o usuario ausente/inactivo.'],
    [403, 'AUDIT_FORBIDDEN', 'Rol actual no autorizado.'],
    [
      503,
      'AUDIT_UNAVAILABLE',
      'Base, servicio, comunicación interna o timeout.',
    ],
    ...(tipo === 'detalle'
      ? [[404, 'AUDIT_EVENT_NOT_FOUND', 'UUID válido sin evento.']]
      : []),
  ] as const) {
    decoradores.push(
      ApiResponse({
        status: Number(status),
        description: String(description),
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['statusCode', 'code', 'message', 'correlationId'],
          properties: {
            statusCode: { type: 'integer', example: status },
            code: { type: 'string', example: code },
            message: { type: 'string' },
            correlationId: uuid,
          },
        },
      }),
    );
  }
  if (tipo === 'detalle')
    decoradores.push(
      ApiParam({
        name: 'eventId',
        format: 'uuid',
        description: 'UUID v4, normalizado a minúsculas; no admite query.',
      }),
    );
  else {
    for (const [name, description] of [
      [
        'incidentId',
        'UUID de incidencia; sin eventos devuelve vacío sin comprobar existencia.',
      ],
      ['actorType', 'user o service.'],
      ['actorId', 'Requiere actorType: UUID de usuario o backend.priority.'],
      ['action', 'Una de las cinco acciones v1.'],
      ['from', 'Día UTC real inclusivo YYYY-MM-DD.'],
      [
        'to',
        'Día UTC real inclusivo, aplicado hasta medianoche siguiente exclusiva.',
      ],
    ] as const)
      decoradores.push(
        ApiQuery({
          name,
          required: false,
          type: String,
          description:
            description +
            ' Filtros por intersección; sin repeticiones, anidación ni vacíos.',
        }),
      );
    if (tipo === 'listado')
      decoradores.push(
        ApiQuery({
          name: 'limit',
          required: false,
          schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
        }),
        ApiQuery({
          name: 'cursor',
          required: false,
          schema: { type: 'string', maxLength: 4096 },
          description:
            'Opaco autenticado y ligado a filtros normalizados; modificar filtros obliga a reiniciar.',
        }),
      );
    else
      decoradores.push(
        ApiQuery({
          name: 'granularity',
          required: false,
          enum: ['day', 'week', 'month'],
          description:
            'day por defecto; UTC, semanas desde lunes. Ambos extremos o ninguno: últimos 30 días incluyendo hoy; máximo 366 inclusivos. Rechaza limit/cursor.',
        }),
      );
  }
  return applyDecorators(...decoradores);
}
