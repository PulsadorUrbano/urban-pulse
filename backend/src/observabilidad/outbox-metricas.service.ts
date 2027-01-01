import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { MuestreoService } from './muestreo.service.js';
import { ObservabilidadService } from './observabilidad.service.js';

export class OutboxMetricasService extends MuestreoService {
  private readonly prisma?: PrismaClient;
  constructor(observabilidad: ObservabilidadService, databaseUrl: string) {
    super(observabilidad, 'sql');
    if (observabilidad.configuracion.habilitado)
      this.prisma = new PrismaClient({
        adapter: new PrismaPg({
          connectionString: databaseUrl,
          max: 1,
          connectionTimeoutMillis: 1000,
          query_timeout: 1000,
          statement_timeout: 1000,
        }),
      });
  }
  protected async recoger(): Promise<void> {
    if (!this.prisma) return;
    const [fila] = await this.prisma.$queryRaw<
      { pendientes: bigint; antiguedad: number }[]
    >`
      SELECT count(*) AS pendientes,
        COALESCE(GREATEST(0, extract(epoch FROM clock_timestamp() - min("fechaCreacion"))), 0)::float8 AS antiguedad
      FROM "audit_outbox" WHERE "fechaPublicacion" IS NULL`;
    if (!fila) throw new Error('MUESTRA_AUSENTE');
    if (!this.detenido)
      this.observabilidad.muestraSql(Number(fila.pendientes), fila.antiguedad);
  }
  protected async cerrar(): Promise<void> {
    await this.prisma?.$disconnect();
  }
}
