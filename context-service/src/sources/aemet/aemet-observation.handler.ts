import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AEMET_DEFAULTS,
  SOURCE_KEYS,
  computeSha256,
  type SourceHandlerResult,
  type SourceIngestionHandler,
  type SourceRunContext,
} from '../../contracts/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  AemetClientService,
  decodeAemetBuffer,
} from './aemet-client.service.js';
import { parseAemetObservations } from './aemet-observation.normalizer.js';
import {
  computeRetentionCutoff,
  resolveWeatherRetentionDays,
} from './aemet-retention.utils.js';

/**
 * Handler de ingesta historica para observacion meteorologica convencional AEMET (estacion 6155A).
 */
@Injectable()
export class AemetObservationHandler implements SourceIngestionHandler {
  readonly sourceKey = SOURCE_KEYS.AEMET_OBSERVATION;

  constructor(
    private readonly aemetClient: AemetClientService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  async ingest(ctx: SourceRunContext): Promise<SourceHandlerResult> {
    const download = await this.aemetClient.fetchDataset(
      ctx.http,
      ctx.datasetUrl,
    );
    const contentHash = computeSha256(download.buffer);

    if (ctx.lastContentHash !== null && ctx.lastContentHash === contentHash) {
      let dataAsOf: Date | null = ctx.lastDataAsOf ?? download.lastModified;
      if (dataAsOf === null) {
        const decodedText = decodeAemetBuffer(
          download.buffer,
          download.contentType,
        );
        const observations = parseAemetObservations(
          decodedText,
          AEMET_DEFAULTS.STATION_ID,
        );
        dataAsOf =
          observations.length > 0
            ? observations[observations.length - 1].observedAt
            : null;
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

    const decodedText = decodeAemetBuffer(
      download.buffer,
      download.contentType,
    );
    const observations = parseAemetObservations(
      decodedText,
      AEMET_DEFAULTS.STATION_ID,
    );

    const retentionDays = resolveWeatherRetentionDays(this.configService);
    const retentionCutoff = computeRetentionCutoff(ctx.now, retentionDays);

    await this.prisma.$transaction(async (tx) => {
      for (const obs of observations) {
        await tx.weatherObservation.upsert({
          where: {
            stationId_observedAt: {
              stationId: obs.stationId,
              observedAt: obs.observedAt,
            },
          },
          create: {
            stationId: obs.stationId,
            stationName: obs.stationName,
            observedAt: obs.observedAt,
            temperatureC: obs.temperatureC,
            minTemperatureC: obs.minTemperatureC,
            maxTemperatureC: obs.maxTemperatureC,
            humidityPct: obs.humidityPct,
            precipitationMm: obs.precipitationMm,
            windSpeedKmh: obs.windSpeedKmh,
            windGustKmh: obs.windGustKmh,
            windDirectionDeg: obs.windDirectionDeg,
            pressureHpa: obs.pressureHpa,
            rawPayload: obs.rawPayload,
            ingestedAt: ctx.now,
          },
          update: {
            stationName: obs.stationName,
            temperatureC: obs.temperatureC,
            minTemperatureC: obs.minTemperatureC,
            maxTemperatureC: obs.maxTemperatureC,
            humidityPct: obs.humidityPct,
            precipitationMm: obs.precipitationMm,
            windSpeedKmh: obs.windSpeedKmh,
            windGustKmh: obs.windGustKmh,
            windDirectionDeg: obs.windDirectionDeg,
            pressureHpa: obs.pressureHpa,
            rawPayload: obs.rawPayload,
            ingestedAt: ctx.now,
          },
        });
      }

      await tx.weatherObservation.deleteMany({
        where: {
          observedAt: {
            lt: retentionCutoff,
          },
        },
      });
    });

    const latestObservedAt =
      observations.length > 0
        ? observations[observations.length - 1].observedAt
        : (download.lastModified ?? ctx.now);

    return {
      status: 'success',
      httpStatus: download.httpStatus,
      attempts: download.attempts,
      contentHash,
      recordsRead: observations.length,
      recordsWritten: observations.length,
      dataAsOf: latestObservedAt,
    };
  }
}
