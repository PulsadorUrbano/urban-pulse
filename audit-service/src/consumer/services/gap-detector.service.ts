import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../persistence/prisma.service.js';

@Injectable()
export class GapDetectorService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async detect(
    incidentIdValue: string,
  ): Promise<{ desde: number; hasta: number }[]> {
    const intervals = await this.prisma.$queryRaw<
      { desde: bigint; hasta: bigint }[]
    >`
      WITH versiones AS (
        SELECT incident_version AS actual,
          lag(incident_version, 1, 0::bigint) OVER (ORDER BY incident_version) AS anterior
        FROM audit_events WHERE incident_id = ${incidentIdValue}::uuid
      )
      SELECT anterior + 1 AS desde, actual - 1 AS hasta FROM versiones
      WHERE actual > anterior + 1 ORDER BY actual`;
    return intervals.map(({ desde: rangeStart, hasta: rangeEnd }) => ({
      desde: Number(rangeStart),
      hasta: Number(rangeEnd),
    }));
  }
}
