import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  CandidatoDuplicado,
  ConsultaCandidatos,
  PaginaCandidatos,
} from '../types/candidatos-duplicados.js';

// Peso de cada señal. Si falta la categoría, se reparte entre las demás.
const PESO_LUGAR = 0.35;
const PESO_TEXTO = 0.35;
const PESO_CATEGORIA = 0.2;
const PESO_TIEMPO = 0.1;

const METROS_POR_GRADO = 111_320;

@Injectable()
export class CandidatosDuplicadosService {
  private readonly logger = new Logger(CandidatosDuplicadosService.name);
  private readonly metros: number;
  private readonly dias: number;
  private readonly minimo: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.metros = leerNumero(config, 'DUPLICATES_MAX_DISTANCE_M', 100, 1000);
    this.dias = leerNumero(config, 'DUPLICATES_MAX_DAYS', 7, 365);
    this.minimo = leerNumero(config, 'DUPLICATES_MIN_SCORE', 0.5, 1);
  }

  /** Solo sugiere parejas que cumplen las reglas de unión; nunca une incidencias. */
  async consultar(consulta: ConsultaCandidatos): Promise<PaginaCandidatos> {
    const { limit } = consulta;
    let filas: { item: CandidatoDuplicado }[];
    try {
      filas = await this.prisma.$queryRaw<{ item: CandidatoDuplicado }[]>(
        this.construirConsulta(consulta),
      );
    } catch {
      this.logger.error('No se pudieron consultar los posibles duplicados.');
      throw new ServiceUnavailableException(
        'No se pudieron consultar los posibles duplicados',
      );
    }
    const items = filas.slice(0, limit).map(({ item }) => item);
    const ultimo = items.at(-1);
    return {
      items,
      limit,
      nextCursor:
        filas.length > limit && ultimo
          ? Buffer.from(
              JSON.stringify({
                score: ultimo.score,
                childId: ultimo.child.id,
                principalId: ultimo.principal.id,
              }),
            ).toString('base64url')
          : null,
    };
  }

  construirConsulta({
    limit,
    incidentId,
    cursor,
  }: ConsultaCandidatos): Prisma.Sql {
    const grados = this.metros / METROS_POR_GRADO;
    const deIncidencia = incidentId
      ? Prisma.sql`AND ${incidentId}::uuid IN (h.id, p.id)`
      : Prisma.empty;
    const siguiente = cursor
      ? Prisma.sql`AND (score < ${cursor.score}::float8 OR (score = ${cursor.score}::float8
          AND (child_id, principal_id) > (${cursor.childId}::uuid, ${cursor.principalId}::uuid)))`
      : Prisma.empty;
    // h es la posible hija y p la posible principal. Los enums se comparan por su orden.
    return Prisma.sql`
      WITH parejas AS (
        SELECT h.id AS child_id, p.id AS principal_id,
          h."urbanAssetId" = p."urbanAssetId" AS mismo_activo,
          h."categoryId" = p."categoryId" AS misma_categoria,
          d.metros,
          abs(extract(epoch FROM h."createdAt" - p."createdAt"))::float8 / 3600 AS horas
        FROM "Incident" h
        JOIN "IncidentLocation" lh ON lh."incidentId" = h.id
        CROSS JOIN LATERAL (
          SELECT l."incidentId" AS id FROM "IncidentLocation" l
          WHERE ST_SetSRID(ST_MakePoint(l.longitude, l.latitude), 4326) && ST_MakeEnvelope(
            lh.longitude - ${grados}::float8 / greatest(cos(radians(lh.latitude)), 0.01),
            lh.latitude - ${grados}::float8,
            lh.longitude + ${grados}::float8 / greatest(cos(radians(lh.latitude)), 0.01),
            lh.latitude + ${grados}::float8, 4326)
          UNION
          SELECT a.id FROM "Incident" a WHERE a."urbanAssetId" = h."urbanAssetId"
        ) cercana
        JOIN "Incident" p ON p.id = cercana.id
        JOIN "IncidentLocation" lp ON lp."incidentId" = p.id
        CROSS JOIN LATERAL (
          SELECT ST_DistanceSphere(ST_MakePoint(lh.longitude, lh.latitude),
            ST_MakePoint(lp.longitude, lp.latitude)) AS metros
        ) d
        WHERE h.id <> p.id
          AND h."principalId" IS NULL AND p."principalId" IS NULL
          AND h.status IN ('reported', 'validated')
          AND h."departmentId" IS NULL AND h."teamId" IS NULL AND h."technicianId" IS NULL
          AND NOT EXISTS (SELECT 1 FROM "Incident" x WHERE x."principalId" = h.id)
          AND p.status IN ('reported', 'validated', 'assigned', 'in_progress')
          AND p.status >= h.status AND p.priority >= h.priority
          AND (h."urbanAssetId" IS NULL OR p."urbanAssetId" IS NULL OR h."urbanAssetId" = p."urbanAssetId")
          AND (h."urbanAssetId" = p."urbanAssetId" OR (d.metros <= ${this.metros}::float8
            AND h."createdAt" BETWEEN p."createdAt" - ${this.dias}::float8 * interval '1 day'
              AND p."createdAt" + ${this.dias}::float8 * interval '1 day'))
          -- Si cualquiera de las dos podría ser la principal, se propone la más antigua.
          AND NOT (p.status = h.status AND p.priority = h.priority AND p."departmentId" IS NULL
            AND (h."createdAt", h.id) < (p."createdAt", p.id)
            AND NOT EXISTS (SELECT 1 FROM "Incident" x WHERE x."principalId" = p.id))
          ${deIncidencia}
      ), comparadas AS (
        SELECT parejas.*, greatest(
          similarity(unaccent(h.title), unaccent(p.title)),
          similarity(unaccent(h.title || ' ' || h.description), unaccent(p.title || ' ' || p.description))
        )::float8 AS texto
        FROM parejas JOIN "Incident" h ON h.id = child_id JOIN "Incident" p ON p.id = principal_id
      ), puntuadas AS (
        SELECT *, round(((
          ${PESO_LUGAR}::float8 * CASE WHEN mismo_activo THEN 1 ELSE 1 - metros / ${this.metros}::float8 END
          + ${PESO_TEXTO}::float8 * texto
          + ${PESO_CATEGORIA}::float8 * coalesce(misma_categoria::int, 0)
          + ${PESO_TIEMPO}::float8 * greatest(1 - horas / (24 * ${this.dias}::float8), 0)
        ) / CASE WHEN misma_categoria IS NULL THEN ${1 - PESO_CATEGORIA}::float8 ELSE 1 END)::numeric, 4)::float8 AS score
        FROM comparadas
      ), pagina AS (
        SELECT * FROM puntuadas WHERE score >= ${this.minimo}::float8 ${siguiente}
        ORDER BY score DESC, child_id, principal_id LIMIT ${limit + 1}
      )
      SELECT jsonb_build_object(
        'principal', ${resumen('p', 'lp')}, 'child', ${resumen('h', 'lh')}, 'score', score,
        'reasons', jsonb_build_object('sameUrbanAsset', mismo_activo, 'sameCategory', misma_categoria,
          'distanceMeters', round(metros), 'hoursApart', round(horas),
          'textSimilarity', round(texto::numeric, 2))) AS item
      FROM pagina
      JOIN "Incident" h ON h.id = child_id JOIN "IncidentLocation" lh ON lh."incidentId" = h.id
      JOIN "Incident" p ON p.id = principal_id JOIN "IncidentLocation" lp ON lp."incidentId" = p.id
      ORDER BY score DESC, child_id, principal_id`;
  }
}

/** Los alias son constantes de este archivo, nunca datos de la petición. */
function resumen(i: 'h' | 'p', l: 'lh' | 'lp'): Prisma.Sql {
  return Prisma.raw(`jsonb_build_object('id', ${i}.id, 'title', ${i}.title,
    'status', ${i}.status, 'priority', ${i}.priority, 'categoryId', ${i}."categoryId",
    'latitude', ${l}.latitude, 'longitude', ${l}.longitude,
    'createdAt', to_char(${i}."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))`);
}

function leerNumero(
  config: ConfigService,
  nombre: string,
  porDefecto: number,
  maximo: number,
): number {
  const texto = config.get<string>(nombre)?.trim();
  if (!texto) return porDefecto;
  const numero = Number(texto);
  if (!(numero > 0 && numero <= maximo))
    throw new Error(`${nombre} debe ser mayor que 0 y no superar ${maximo}`);
  return numero;
}
