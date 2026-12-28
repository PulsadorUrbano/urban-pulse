import { Injectable, Logger } from '@nestjs/common';
import {
  SOURCE_KEYS,
  computeSha256,
  type SourceHandlerResult,
  type SourceIngestionHandler,
  type SourceRunContext,
} from '../../contracts/index.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  extractPopulationYear,
  normalizeMalagaPopulationCsv,
} from './malaga-population.normalizer.js';

@Injectable()
export class MalagaPopulationHandler implements SourceIngestionHandler {
  readonly sourceKey = SOURCE_KEYS.MALAGA_POPULATION;
  private readonly logger = new Logger(MalagaPopulationHandler.name);

  constructor(private readonly prisma: PrismaService) {}

  async ingest(ctx: SourceRunContext): Promise<SourceHandlerResult> {
    const response = await ctx.http.fetchBuffer({ url: ctx.datasetUrl });
    const contentHash = computeSha256(response.buffer);

    if (ctx.lastContentHash === contentHash) {
      const year = extractPopulationYear(ctx.datasetUrl, response.lastModified);
      const dataAsOf =
        ctx.lastDataAsOf ??
        response.lastModified ??
        new Date(Date.UTC(year, 0, 1));
      this.logger.log(
        `Sin cambios en padron municipal (ano=${year}, sha256=${contentHash.slice(0, 12)}).`,
      );
      return {
        status: 'skipped',
        httpStatus: response.status,
        attempts: response.attempts,
        contentHash,
        recordsRead: 0,
        recordsWritten: 0,
        dataAsOf,
      };
    }

    // Normalizar y agregar antes de abrir la transaccion para no borrar datos ante un CSV corrupto.
    const normalized = normalizeMalagaPopulationCsv(response.buffer, {
      datasetUrl: ctx.datasetUrl,
      lastModified: response.lastModified,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.populationStat.deleteMany({
        where: { year: normalized.year },
      });

      await tx.populationStat.createMany({
        data: normalized.items.map((item) => ({
          neighbourhoodCode: item.neighbourhoodCode,
          year: item.year,
          totalPopulation: item.totalPopulation,
          menPopulation: item.menPopulation,
          womenPopulation: item.womenPopulation,
          dataAsOf: normalized.dataAsOf,
          updatedAt: ctx.now,
        })),
      });
    });

    this.logger.log(
      `Padron municipal ${normalized.year} agregado y persistido: ${normalized.items.length} barrios (${normalized.recordsRead} filas leidas).`,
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
