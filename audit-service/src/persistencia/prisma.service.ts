import type { BeforeApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

export class PrismaService extends PrismaClient implements BeforeApplicationShutdown {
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

  // Los consumidores drenan en onModuleDestroy antes de cerrar su persistencia.
  async beforeApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
