import { Injectable, Logger } from '@nestjs/common';
import {
  computeSha256,
  detectXmlServiceException,
  SOURCE_KEYS,
  type SourceHandlerResult,
  type SourceIngestionHandler,
  type SourceKey,
  type SourceRunContext,
} from '../../contracts/index.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { resolveDataAsOf } from './malaga-geojson.utils.js';
import { normalizeMalagaUrbanFeatureDataset } from './malaga-urban-feature.normalizer.js';

const INSERT_BATCH_SIZE = 200;
const TRANSACTION_OPTIONS = {
  maxWait: 10_000,
  timeout: 60_000,
} as const;

export type UrbanFeatureType =
  | 'container_rsu'
  | 'container_packaging'
  | 'container_paper'
  | 'container_glass'
  | 'drinking_fountain';

export type UrbanFeatureCategory = 'waste_container' | 'drinking_fountain';

export abstract class BaseMalagaUrbanFeatureHandler
  implements SourceIngestionHandler
{
  abstract readonly sourceKey: SourceKey;
  protected abstract readonly featureType: UrbanFeatureType;
  protected abstract readonly category: UrbanFeatureCategory;

  private readonly logger: Logger;

  protected constructor(protected readonly prisma: PrismaService) {
    this.logger = new Logger(new.target.name);
  }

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
    const normalized = normalizeMalagaUrbanFeatureDataset(
      fetched.buffer,
      this.sourceKey,
    );

    if (normalized.skippedCount > 0) {
      this.logger.warn(
        `Fuente ${this.sourceKey}: se omitieron ${normalized.skippedCount} features invalidas de ${normalized.recordsRead} leidas.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // Reemplazo acotado exclusivamente al source_key de esta fuente
      await tx.$executeRaw`
        DELETE FROM "urban_feature"
        WHERE "source_key" = ${this.sourceKey}
      `;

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
            ${this.sourceKey},
            ${record.externalId},
            ${this.featureType},
            ${this.category},
            ${record.name},
            ${record.address},
            CAST(${propertiesJson} AS jsonb),
            ST_SetSRID(ST_GeomFromGeoJSON(${geojson}), 4326),
            ${dataAsOf},
            ${ctx.now}
          )`;
        });

        await tx.$executeRaw(Prisma.sql`
          INSERT INTO "urban_feature" (
            "source_key",
            "external_id",
            "feature_type",
            "category",
            "name",
            "address",
            "properties",
            "geom",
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

@Injectable()
export class MalagaContainersRsuHandler extends BaseMalagaUrbanFeatureHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_CONTAINERS_RSU;
  protected readonly featureType: UrbanFeatureType = 'container_rsu';
  protected readonly category: UrbanFeatureCategory = 'waste_container';

  constructor(prisma: PrismaService) {
    super(prisma);
  }
}

@Injectable()
export class MalagaContainersPackagingHandler extends BaseMalagaUrbanFeatureHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_CONTAINERS_PACKAGING;
  protected readonly featureType: UrbanFeatureType = 'container_packaging';
  protected readonly category: UrbanFeatureCategory = 'waste_container';

  constructor(prisma: PrismaService) {
    super(prisma);
  }
}

@Injectable()
export class MalagaContainersPaperHandler extends BaseMalagaUrbanFeatureHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_CONTAINERS_PAPER;
  protected readonly featureType: UrbanFeatureType = 'container_paper';
  protected readonly category: UrbanFeatureCategory = 'waste_container';

  constructor(prisma: PrismaService) {
    super(prisma);
  }
}

@Injectable()
export class MalagaContainersGlassHandler extends BaseMalagaUrbanFeatureHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_CONTAINERS_GLASS;
  protected readonly featureType: UrbanFeatureType = 'container_glass';
  protected readonly category: UrbanFeatureCategory = 'waste_container';

  constructor(prisma: PrismaService) {
    super(prisma);
  }
}

@Injectable()
export class MalagaDrinkingFountainsHandler extends BaseMalagaUrbanFeatureHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_DRINKING_FOUNTAINS;
  protected readonly featureType: UrbanFeatureType = 'drinking_fountain';
  protected readonly category: UrbanFeatureCategory = 'drinking_fountain';

  constructor(prisma: PrismaService) {
    super(prisma);
  }
}
