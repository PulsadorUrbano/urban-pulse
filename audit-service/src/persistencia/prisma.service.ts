import type { OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(databaseUrl: string) {
    super({
      adapter: new PrismaPg({
        connectionString: databaseUrl,
        max: 5,
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
        statement_timeout: 1000,
      }),
    });
  }

  async comprobarDisponibilidad(): Promise<void> {
    // Verifica conexión y tabla migrada sin cargar contenido del historial.
    await this.$queryRaw`SELECT "event_id" FROM "audit_events" LIMIT 0`;
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
