import { Injectable, Logger } from '@nestjs/common';
import {
  SOURCE_KEYS,
  computeSha256,
  type SourceHandlerResult,
  type SourceIngestionHandler,
  type SourceRunContext,
} from '../../contracts/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { normalizeMalagaNeighbourhoodsGeoJson } from './malaga-neighbourhoods.normalizer.js';

@Injectable()
export class MalagaNeighbourhoodsHandler implements SourceIngestionHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_NEIGHBOURHOODS;
  private readonly logger = new Logger(MalagaNeighbourhoodsHandler.name);

  constructor(private readonly prisma: PrismaService) {}

  async ingest(ctx: SourceRunContext): Promise<SourceHandlerResult> {
    const response = await ctx.http.fetchBuffer({ url: ctx.datasetUrl });
    const contentHash = computeSha256(response.buffer);

    if (ctx.lastContentHash === contentHash) {
      this.logger.log(
        `Sin cambios en cartografia de barrios (sha256=${contentHash.slice(0, 12)}).`,
      );
      return {
        status: 'skipped',
        httpStatus: response.status,
        attempts: response.attempts,
        contentHash,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf: ctx.lastDataAsOf ?? response.lastModified ?? null,
      };
    }

    // Normalizar antes de abrir la transaccion para nunca tocar los datos vigentes ante un payload corrupto.
    const normalized = normalizeMalagaNeighbourhoodsGeoJson(response.buffer, {
      lastModified: response.lastModified,
      now: ctx.now,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`DELETE FROM "neighbourhood"`;

      for (const item of normalized.items) {
        const geojson = JSON.stringify(item.geometry);
        await tx.$executeRaw`
          INSERT INTO "neighbourhood" (
            "code",
            "name",
            "district_code",
            "district_name",
            "geom",
            "data_as_of",
            "updated_at"
          ) VALUES (
            ${item.code},
            ${item.name},
            ${item.districtCode},
            ${item.districtName},
            ST_Multi(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(${geojson}), 4326))),
            ${normalized.dataAsOf},
            ${ctx.now}
          )
        `;
      }
    });

    this.logger.log(
      `Cartografia de barrios actualizada: ${normalized.items.length} barrios persistidos (${normalized.recordsRead} entidades leidas).`,
    );

    return {
      status: 'success',
      httpStatus: response.status,
      attempts: response.attempts,
      contentHash,
      recordsRead: normalized.recordsRead,
      recordsWritten: normalized.items.length,
      dataAsOf: normalized.dataAsOf,
    };
  }
}
