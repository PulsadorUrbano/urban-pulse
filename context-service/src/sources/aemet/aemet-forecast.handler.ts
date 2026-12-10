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
import { parseAemetForecasts } from './aemet-forecast.normalizer.js';
import {
  computeRetentionCutoff,
  resolveWeatherRetentionDays,
} from './aemet-retention.utils.js';

/**
 * Handler de ingesta historica para prediccion horaria municipal AEMET (Malaga 29067).
 */
@Injectable()
export class AemetForecastHandler implements SourceIngestionHandler {
  readonly sourceKey = SOURCE_KEYS.AEMET_FORECAST;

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
        const forecasts = parseAemetForecasts(
          decodedText,
          AEMET_DEFAULTS.MUNICIPALITY_CODE,
        );
        dataAsOf =
          forecasts.length > 0
            ? forecasts.reduce(
                (latest, slot) =>
                  slot.issuedAt.getTime() > latest.getTime()
                    ? slot.issuedAt
                    : latest,
                forecasts[0].issuedAt,
              )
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
    const forecasts = parseAemetForecasts(
      decodedText,
      AEMET_DEFAULTS.MUNICIPALITY_CODE,
    );

    const retentionDays = resolveWeatherRetentionDays(this.configService);
    const retentionCutoff = computeRetentionCutoff(ctx.now, retentionDays);

    await this.prisma.$transaction(async (tx) => {
      for (const slot of forecasts) {
        await tx.weatherForecast.upsert({
          where: {
            municipalityCode_issuedAt_validFrom: {
              municipalityCode: slot.municipalityCode,
              issuedAt: slot.issuedAt,
              validFrom: slot.validFrom,
            },
          },
          create: {
            municipalityCode: slot.municipalityCode,
            municipalityName: slot.municipalityName,
            issuedAt: slot.issuedAt,
            validFrom: slot.validFrom,
            validTo: slot.validTo,
            temperatureC: slot.temperatureC,
            feelsLikeC: slot.feelsLikeC,
            humidityPct: slot.humidityPct,
            precipitationMm: slot.precipitationMm,
            precipitationProbPct: slot.precipitationProbPct,
            windSpeedKmh: slot.windSpeedKmh,
            windDirection: slot.windDirection,
            skyStateCode: slot.skyStateCode,
            skyStateDescription: slot.skyStateDescription,
            rawPayload: slot.rawPayload,
            ingestedAt: ctx.now,
          },
          update: {
            municipalityName: slot.municipalityName,
            validTo: slot.validTo,
            temperatureC: slot.temperatureC,
            feelsLikeC: slot.feelsLikeC,
            humidityPct: slot.humidityPct,
            precipitationMm: slot.precipitationMm,
            precipitationProbPct: slot.precipitationProbPct,
            windSpeedKmh: slot.windSpeedKmh,
            windDirection: slot.windDirection,
            skyStateCode: slot.skyStateCode,
            skyStateDescription: slot.skyStateDescription,
            rawPayload: slot.rawPayload,
            ingestedAt: ctx.now,
          },
        });
      }

      await tx.weatherForecast.deleteMany({
        where: {
          validTo: {
            lt: retentionCutoff,
          },
        },
      });
    });

    const dataAsOf =
      forecasts.length > 0
        ? forecasts.reduce(
            (latest, slot) =>
              slot.issuedAt.getTime() > latest.getTime()
                ? slot.issuedAt
                : latest,
            forecasts[0].issuedAt,
          )
        : (download.lastModified ?? ctx.now);

    return {
      status: 'success',
      httpStatus: download.httpStatus,
      attempts: download.attempts,
      contentHash,
      recordsRead: forecasts.length,
      recordsWritten: forecasts.length,
      dataAsOf,
    };
  }
}
