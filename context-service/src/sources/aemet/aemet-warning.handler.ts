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
import { parseAemetWarningBatchFromBuffer } from './aemet-warning.normalizer.js';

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
      let dataAsOf: Date | null = ctx.lastDataAsOf ?? download.lastModified;
      if (dataAsOf === null) {
        const parsed = parseAemetWarningBatchFromBuffer(
          download.buffer,
          download.contentType,
        );
        dataAsOf = parsed.latestSentAt;
      }

      return {
        status: 'skipped',
        httpStatus: download.httpStatus,
        attempts: download.attempts,
        contentHash,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf,
      };
    }

    const batch = parseAemetWarningBatchFromBuffer(
      download.buffer,
      download.contentType,
    );
    let supersededCount = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const warning of batch.warnings) {
        const geomJson =
          warning.geom !== null ? JSON.stringify(warning.geom) : null;
        const rawPayloadJson = JSON.stringify(warning.rawPayload);
        const capReferences = [...warning.references];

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
            "msg_type",
            "cap_references",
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
            ${warning.msgType},
            ${capReferences}::text[],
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
            "msg_type" = EXCLUDED."msg_type",
            "cap_references" = EXCLUDED."cap_references",
            "sent_at" = EXCLUDED."sent_at",
            "effective_at" = EXCLUDED."effective_at",
            "onset_at" = EXCLUDED."onset_at",
            "expires_at" = EXCLUDED."expires_at",
            "geom" = EXCLUDED."geom",
            "raw_payload" = EXCLUDED."raw_payload",
            "ingested_at" = EXCLUDED."ingested_at"
        `;
      }

      for (const transition of batch.transitions) {
        if (transition.referencedIdentifiers.length === 0) {
          continue;
        }
        const referencedIds = [...transition.referencedIdentifiers];
        const updated = await tx.$executeRaw`
          UPDATE "weather_warning"
          SET
            "superseded_at" = ${transition.sentAt},
            "superseded_by" = ${transition.capIdentifier}
          WHERE "cap_identifier" = ANY(${referencedIds}::text[])
            AND "cap_identifier" <> ${transition.capIdentifier}
            AND ("superseded_at" IS NULL OR "superseded_at" > ${transition.sentAt})
        `;
        if (typeof updated === 'number' && Number.isFinite(updated)) {
          supersededCount += updated;
        }
      }

      await tx.weatherWarning.deleteMany({
        where: {
          expiresAt: {
            lt: retentionCutoff,
          },
        },
      });
    });

    const warningCapIds = new Set(
      batch.warnings.map((warning) => warning.capIdentifier),
    );
    const transitionsWithoutRow = batch.transitions.filter(
      (transition) => !warningCapIds.has(transition.capIdentifier),
    ).length;

    const dataAsOf =
      batch.latestSentAt ?? download.lastModified ?? ctx.now;

    return {
      status: 'success',
      httpStatus: download.httpStatus,
      attempts: download.attempts,
      contentHash,
      recordsRead: batch.warnings.length + transitionsWithoutRow,
      recordsWritten: batch.warnings.length + supersededCount,
      dataAsOf,
    };
  }
}
