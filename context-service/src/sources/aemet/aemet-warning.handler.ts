import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SOURCE_KEYS,
  computeSha256,
  type SourceHandlerResult,
  type SourceIngestionHandler,
  type SourceRunContext,
} from '../../contracts/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  AemetApiError,
  AemetClientService,
  type AemetDownloadResult,
} from './aemet-client.service.js';
import {
  computeRetentionCutoff,
  resolveWeatherRetentionDays,
} from './aemet-retention.utils.js';
import { parseAemetWarningsFromBuffer } from './aemet-warning.normalizer.js';

/**
 * Handler de ingesta historica para avisos meteorologicos CAP 1.2 AEMET (area 61, filtrado a Malaga).
 */
@Injectable()
export class AemetWarningHandler implements SourceIngestionHandler {
  readonly sourceKey = SOURCE_KEYS.AEMET_WARNING;

  constructor(
    private readonly aemetClient: AemetClientService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async ingest(ctx: SourceRunContext): Promise<SourceHandlerResult> {
    const retentionDays = resolveWeatherRetentionDays(this.configService);
    const retentionCutoff = computeRetentionCutoff(ctx.now, retentionDays);

    let download: AemetDownloadResult;
    try {
      download = await this.aemetClient.fetchDataset(ctx.http, ctx.datasetUrl);
    } catch (error: unknown) {
      // AEMET devuelve estado 404 cuando no existen avisos activos en el area consultada
      if (error instanceof AemetApiError && error.estado === 404) {
        await this.prisma.$transaction(async (tx) => {
          await tx.weatherWarning.deleteMany({
            where: {
              expiresAt: {
                lt: retentionCutoff,
              },
            },
          });
        });

        return {
          status: 'success',
          httpStatus: 404,
          attempts: error.attempts,
          recordsRead: 0,
          recordsWritten: 0,
          dataAsOf: ctx.now,
        };
      }
      throw error;
    }

    const contentHash = computeSha256(download.buffer);
    if (ctx.lastContentHash !== null && ctx.lastContentHash === contentHash) {
      return {
        status: 'skipped',
        httpStatus: download.httpStatus,
        attempts: download.attempts,
        contentHash,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf: download.lastModified ?? ctx.now,
      };
    }

    const warnings = parseAemetWarningsFromBuffer(
      download.buffer,
      download.contentType,
    );

    await this.prisma.$transaction(async (tx) => {
      for (const warning of warnings) {
        const geomJson =
          warning.geom !== null ? JSON.stringify(warning.geom) : null;
        const rawPayloadJson = JSON.stringify(warning.rawPayload);

        await tx.$executeRaw`
          INSERT INTO "weather_warning" (
            "cap_identifier",
            "area_code",
            "area_name",
            "event",
            "severity",
            "urgency",
            "certainty",
            "level",
            "headline",
            "description",
            "sent_at",
            "effective_at",
            "onset_at",
            "expires_at",
            "geom",
            "raw_payload",
            "ingested_at"
          ) VALUES (
            ${warning.capIdentifier},
            ${warning.areaCode},
            ${warning.areaName},
            ${warning.event},
            ${warning.severity},
            ${warning.urgency},
            ${warning.certainty},
            ${warning.level},
            ${warning.headline},
            ${warning.description},
            ${warning.sentAt},
            ${warning.effectiveAt},
            ${warning.onsetAt},
            ${warning.expiresAt},
            CASE
              WHEN ${geomJson}::text IS NULL THEN NULL
              ELSE ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(${geomJson}::text), 4326))
            END,
            ${rawPayloadJson}::jsonb,
            ${ctx.now}
          )
          ON CONFLICT ("cap_identifier", "area_code") DO UPDATE SET
            "area_name" = EXCLUDED."area_name",
            "event" = EXCLUDED."event",
            "severity" = EXCLUDED."severity",
            "urgency" = EXCLUDED."urgency",
            "certainty" = EXCLUDED."certainty",
            "level" = EXCLUDED."level",
            "headline" = EXCLUDED."headline",
            "description" = EXCLUDED."description",
            "sent_at" = EXCLUDED."sent_at",
            "effective_at" = EXCLUDED."effective_at",
            "onset_at" = EXCLUDED."onset_at",
            "expires_at" = EXCLUDED."expires_at",
            "geom" = EXCLUDED."geom",
            "raw_payload" = EXCLUDED."raw_payload",
            "ingested_at" = EXCLUDED."ingested_at"
        `;
      }

      await tx.weatherWarning.deleteMany({
        where: {
          expiresAt: {
            lt: retentionCutoff,
          },
        },
      });
    });

    const dataAsOf =
      warnings.length > 0
        ? warnings[warnings.length - 1].sentAt
        : (download.lastModified ?? ctx.now);

    return {
      status: 'success',
      httpStatus: download.httpStatus,
      attempts: download.attempts,
      contentHash,
      recordsRead: warnings.length,
      recordsWritten: warnings.length,
      dataAsOf,
    };
  }
}
