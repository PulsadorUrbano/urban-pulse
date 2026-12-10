import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface HealthCheckResponse {
  readonly status: 'ok' | 'error';
  readonly database: 'up' | 'down';
  readonly timestamp: string;
}

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthCheckResponse> {
    const timestamp = new Date().toISOString();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return {
        status: 'ok',
        database: 'up',
        timestamp,
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`Comprobacion de salud fallida contra context-db: ${detail}`);
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        timestamp,
      } satisfies HealthCheckResponse);
    }
  }
}
