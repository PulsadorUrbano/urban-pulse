import { Injectable, Logger } from '@nestjs/common';
import {
  computeSha256,
  detectXmlServiceException,
  SOURCE_KEYS,
  type SourceHandlerResult,
  type SourceIngestionHandler,
  type SourceRunContext,
} from '../../contracts/index.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { resolveDataAsOf } from './malaga-geojson.utils.js';
import { normalizeMalagaTrafficDataset } from './malaga-traffic.normalizer.js';

const INSERT_BATCH_SIZE = 200;
const TRANSACTION_OPTIONS = {
  maxWait: 10_000,
  timeout: 60_000,
} as const;

@Injectable()
export class MalagaTrafficHandler implements SourceIngestionHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_TRAFFIC_RESTRICTIONS;

  private readonly logger = new Logger(MalagaTrafficHandler.name);

  constructor(private readonly prisma: PrismaService) {}

  async ingest(ctx: SourceRunContext): Promise<SourceHandlerResult> {
    const fetched = await ctx.http.fetchBuffer({ url: ctx.datasetUrl });

    const xmlException = detectXmlServiceException(fetched.buffer);
    if (xmlException !== null) {
      throw new Error(
        `Error XML al ingerir ${this.sourceKey}: ${xmlException}`,
      );
    }

    const contentHash = computeSha256(fetched.buffer);
    if (ctx.lastContentHash !== null && ctx.lastContentHash === contentHash) {
      return {
        status: 'skipped',
        httpStatus: fetched.status,
        attempts: fetched.attempts,
        contentHash,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf: ctx.lastDataAsOf ?? fetched.lastModified ?? null,
      };
    }

    const dataAsOf = resolveDataAsOf(fetched.lastModified, ctx.now);

    // Validar y normalizar ANTES de iniciar cualquier transaccion en base de datos
    const normalized = normalizeMalagaTrafficDataset(fetched.buffer);

    if (normalized.skippedCount > 0) {
      this.logger.warn(
        `Fuente ${this.sourceKey}: se omitieron ${normalized.skippedCount} features invalidas de ${normalized.recordsRead} leidas.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM "traffic_restriction"`;

      for (
        let offset = 0;
        offset < normalized.records.length;
        offset += INSERT_BATCH_SIZE
      ) {
        const chunk = normalized.records.slice(
          offset,
          offset + INSERT_BATCH_SIZE,
        );
        const values = chunk.map((record) => {
          const geojson = JSON.stringify(record.geometry);
          const propertiesJson =
            record.properties === null
              ? null
              : JSON.stringify(record.properties);

          return Prisma.sql`(
            ${record.externalId},
            ${record.title},
            ${record.restrictionType},
            ${record.affectation},
            ${record.street},
            ${record.schedule},
            ${record.startsAt},
            ${record.endsAt},
            ST_SetSRID(ST_GeomFromGeoJSON(${geojson}), 4326),
            CAST(${propertiesJson} AS jsonb),
            ${dataAsOf},
            ${ctx.now}
          )`;
        });

        await tx.$executeRaw(Prisma.sql`
          INSERT INTO "traffic_restriction" (
            "external_id",
            "title",
            "restriction_type",
            "affectation",
            "street",
            "schedule",
            "starts_at",
            "ends_at",
            "geom",
            "properties",
            "data_as_of",
            "updated_at"
          ) VALUES ${Prisma.join(values)}
        `);
      }
    }, TRANSACTION_OPTIONS);

    return {
      status: 'success',
      httpStatus: fetched.status,
      attempts: fetched.attempts,
      contentHash,
      recordsRead: normalized.recordsRead,
      recordsWritten: normalized.records.length,
      dataAsOf,
    };
  }
}
