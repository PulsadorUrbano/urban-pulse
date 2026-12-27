import type { BeforeApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export class PrismaService extends PrismaClient implements BeforeApplicationShutdown {
  constructor(databaseUrl: string) {
    super({
      adapter: new PrismaPg({
        connectionString: databaseUrl,
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
      }),
    });
  }

  async comprobarDisponibilidad(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }

  async beforeApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
