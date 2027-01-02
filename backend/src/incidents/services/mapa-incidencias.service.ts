import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  ConsultaMapaIncidencias,
  RespuestaMapaIncidencias,
} from '../types/mapa-incidencias.js';
import type { ConsultaListadoIncidencias } from '../listar-incidencias.pipe.js';
import type {
  IncidentPriority,
  IncidentStatus,
} from '../../generated/prisma/enums.js';
import type { UsuarioIncidencias } from '../types/usuario-incidencias.js';

/** El ámbito autorizado se aplica antes de contar y agrupar. */
export function ambitoMapa(usuario: UsuarioIncidencias): Prisma.Sql {
  switch (usuario.role) {
    case 'civic':
      if (usuario.ciudadanoId) return Prisma.sql`TRUE`;
      throw new ForbiddenException('Se requiere un ciudadano vinculado');
    case 'admin':
    case 'administrative':
    case 'analyst':
      return Prisma.sql`TRUE`;
    case 'department':
      if (usuario.departamentoId)
        return Prisma.sql`i."departmentId" = ${usuario.departamentoId}::uuid`;
      break;
    case 'team':
      if (usuario.equipoId)
        return Prisma.sql`i."teamId" = ${usuario.equipoId}::uuid`;
      break;
    case 'technician':
      if (usuario.equipoId && usuario.esTecnico) {
        return Prisma.sql`i."technicianId" = ${usuario.id}::uuid AND i."teamId" = ${usuario.equipoId}::uuid`;
      }
      break;
  }
  throw new ForbiddenException(
    'El usuario no tiene un ámbito municipal activo para el mapa',
  );
}

@Injectable()
export class MapaIncidenciasService {
  constructor(private readonly prisma: PrismaService) {}

  /** Listado operativo independiente de la ventana geográfica. */
  async consultarTrabajo(
    consulta: ConsultaListadoIncidencias,
    usuario: UsuarioIncidencias,
  ) {
    if (!['department', 'team', 'technician'].includes(usuario.role))
      throw new ForbiddenException('Se requiere un ámbito operativo municipal');
    const { limit, cursor, civicId, ...filtros } = consulta;
    if (
      civicId ||
      filtros.order === 'oldest' ||
      (cursor && cursor.ordenTrabajo === undefined)
    )
      throw new BadRequestException('Consulta de trabajo no válida');
    const condiciones = [
      ambitoMapa(usuario),
      Prisma.sql`i."principalId" IS NULL`,
    ];
    if (filtros.status)
      condiciones.push(
        Prisma.sql`i.status = ${filtros.status}::"IncidentStatus"`,
      );
    if (filtros.priority)
      condiciones.push(
        Prisma.sql`i.priority = ${filtros.priority}::"IncidentPriority"`,
      );
    if (filtros.categoryId)
      condiciones.push(
        Prisma.sql`i."categoryId" = ${filtros.categoryId}::uuid`,
      );
    if (filtros.from)
      condiciones.push(
        Prisma.sql`i."createdAt" >= ${new Date(filtros.from + 'T00:00:00.000Z')}`,
      );
    if (filtros.to) {
      const fin = new Date(filtros.to + 'T00:00:00.000Z');
      fin.setUTCDate(fin.getUTCDate() + 1);
      condiciones.push(Prisma.sql`i."createdAt" < ${fin}`);
    }
    const siguiente = cursor
      ? Prisma.sql`WHERE (orden > ${cursor.ordenTrabajo}
      OR (orden = ${cursor.ordenTrabajo} AND ("createdAt" < ${new Date(cursor.createdAt)}
        OR ("createdAt" = ${new Date(cursor.createdAt)} AND id > ${cursor.id}::uuid))))`
      : Prisma.empty;
    let filas: {
      id: string;
      title: string;
      status: IncidentStatus;
      priority: IncidentPriority;
      createdAt: Date;
      orden: number;
    }[];
    try {
      filas = await this.prisma.$queryRaw(Prisma.sql`
        WITH trabajo AS (
          SELECT i.id, i.title, i.status, i.priority, i."createdAt",
            (CASE WHEN i.status IN ('resolved', 'closed', 'rejected') THEN 3 ELSE 0 END
            + CASE i.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END)::int AS orden
          FROM "Incident" i WHERE ${Prisma.join(condiciones, ' AND ')}
        )
        SELECT * FROM trabajo ${siguiente}
        ORDER BY orden, "createdAt" DESC, id LIMIT ${limit + 1}`);
    } catch {
      throw new ServiceUnavailableException(
        'No se pudo consultar el listado de trabajo',
      );
    }
    const visibles = filas.slice(0, limit);
    const ultima = visibles.at(-1);
    const pagina = cursor?.pagina ?? 0;
    const nextCursor =
      filas.length > limit && ultima
        ? Buffer.from(
            JSON.stringify({
              id: ultima.id,
              createdAt: ultima.createdAt.toISOString(),
              pagina: pagina + 1,
              civicId: null,
              filtros,
              ordenTrabajo: ultima.orden,
            }),
          ).toString('base64url')
        : null;
    return {
      items: visibles.map(({ id, title, status, priority, createdAt }) => ({
        id,
        title,
        status,
        priority,
        createdAt: createdAt.toISOString(),
      })),
      nextCursor,
    };
  }

  async consultar(
    consulta: ConsultaMapaIncidencias,
    usuario: UsuarioIncidencias,
  ): Promise<RespuestaMapaIncidencias> {
    const ambito = ambitoMapa(usuario);
    const {
      bbox: [minLon, minLat, maxLon, maxLat],
      filtros,
      limit,
      zoom,
      statuses,
      categoryIds,
      since,
    } = consulta;
    const condiciones = [
      ambito,
      Prisma.sql`i."principalId" IS NULL`,
      Prisma.sql`
      ST_SetSRID(ST_MakePoint(l.longitude, l.latitude), 4326)
      && ST_MakeEnvelope(${minLon}::float8, ${minLat}::float8, ${maxLon}::float8, ${maxLat}::float8, 4326)`,
    ];
    if (filtros.status)
      condiciones.push(
        Prisma.sql`i.status = ${filtros.status}::"IncidentStatus"`,
      );
    if (statuses)
      condiciones.push(
        Prisma.sql`i.status IN (${Prisma.join(
          statuses.map((estado) => Prisma.sql`${estado}::"IncidentStatus"`),
        )})`,
      );
    if (filtros.priority)
      condiciones.push(
        Prisma.sql`i.priority = ${filtros.priority}::"IncidentPriority"`,
      );
    if (filtros.categoryId)
      condiciones.push(
        Prisma.sql`i."categoryId" = ${filtros.categoryId}::uuid`,
      );
    if (categoryIds)
      condiciones.push(
        Prisma.sql`i."categoryId" IN (${Prisma.join(
          categoryIds.map((categoria) => Prisma.sql`${categoria}::uuid`),
        )})`,
      );
    if (since)
      condiciones.push(Prisma.sql`i."createdAt" >= ${new Date(since)}`);
    if (filtros.from)
      condiciones.push(
        Prisma.sql`i."createdAt" >= ${new Date(`${filtros.from}T00:00:00.000Z`)}`,
      );
    if (filtros.to) {
      const fin = new Date(`${filtros.to}T00:00:00.000Z`);
      fin.setUTCDate(fin.getUTCDate() + 1);
      condiciones.push(Prisma.sql`i."createdAt" < ${fin}`);
    }
    const base = Prisma.sql`FROM "Incident" i JOIN "IncidentLocation" l ON l."incidentId" = i.id
      WHERE ${Prisma.join(condiciones, ' AND ')}`;
    const mode = zoom >= 16 ? 'points' : 'clusters';
    const nivel = Math.floor(zoom);
    // Cuadrícula geográfica anclada al mundo; aproximadamente 64 píxeles en el ecuador.
    const tamanoCelda = 360 / (2 ** nivel * 4);
    const sql =
      mode === 'points'
        ? Prisma.sql`
      SELECT jsonb_build_object('type', 'point', 'id', i.id, 'title', i.title,
        'status', i.status, 'priority', i.priority, 'categoryId', i."categoryId",
        'latitude', l.latitude, 'longitude', l.longitude,
        'createdAt', to_char(i."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) AS item
      ${base} ORDER BY i.id LIMIT ${limit + 1}`
        : Prisma.sql`
      WITH visibles AS (
        SELECT l.latitude, l.longitude, i.priority,
          ST_SnapToGrid(ST_SetSRID(ST_MakePoint(l.longitude, l.latitude), 4326), ${tamanoCelda}::float8) AS celda
        ${base}
      )
      SELECT jsonb_build_object('type', 'cluster',
        'id', concat('grid:', ${nivel}::text, ':', ST_X(celda)::text, ':', ST_Y(celda)::text),
        'latitude', avg(latitude), 'longitude', avg(longitude), 'count', count(*)::int,
        'priority', CASE WHEN bool_or(priority = 'high') THEN 'high' WHEN bool_or(priority = 'medium') THEN 'medium' ELSE 'low' END,
        'bbox', jsonb_build_array(min(longitude), min(latitude), max(longitude), max(latitude))) AS item
      FROM visibles GROUP BY celda ORDER BY ST_X(celda), ST_Y(celda) LIMIT ${limit + 1}`;
    try {
      const filas =
        await this.prisma.$queryRaw<
          { item: RespuestaMapaIncidencias['items'][number] }[]
        >(sql);
      return {
        mode,
        items: filas.slice(0, limit).map((fila) => fila.item),
        limit,
        truncated: filas.length > limit,
      };
    } catch {
      throw new ServiceUnavailableException(
        'No se pudo consultar el mapa de incidencias',
      );
    }
  }
}
