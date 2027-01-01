import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EventoOutboxAuditoria } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  codigoFallo,
  ESPERA_SONDEO_MS,
  esperaPublicacion,
  TIEMPO_RESERVA_MS,
} from '../configuracion/publicador-auditoria.js';
import { ConexionRabbitmqService } from './conexion-rabbitmq.service.js';
import { ObservabilidadService } from '../../observabilidad/observabilidad.service.js';

export type ReservaPublicacion = EventoOutboxAuditoria & {
  tokenPublicacion: string;
  reservaPublicacionHasta: Date;
};

@Injectable()
export class PublicadorOutboxService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(PublicadorOutboxService.name);
  private detenido = false;
  private procesando = false;
  private ciclo?: Promise<void>;
  private despertar?: () => void;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConexionRabbitmqService)
    private readonly transporte: ConexionRabbitmqService,
    @Optional() @Inject(ObservabilidadService) private readonly observabilidad?: ObservabilidadService,
  ) {}

  onApplicationBootstrap(): void {
    if (
      this.transporte.configuracion.habilitado &&
      !this.ciclo &&
      !this.detenido
    ) {
      // No esperar al broker en el arranque HTTP.
      this.ciclo = this.ejecutar();
    }
  }

  private async ejecutar(): Promise<void> {
    let fallosConsecutivos = 0;
    while (!this.detenido) {
      let trabajo = false;
      let espera = ESPERA_SONDEO_MS;
      try {
        trabajo = await this.procesarSiguiente();
        fallosConsecutivos = 0;
      } catch {
        fallosConsecutivos = Math.min(fallosConsecutivos + 1, 7);
        espera = esperaPublicacion(fallosConsecutivos);
        this.logger.warn(
          'Publicador de auditoría temporalmente no disponible.',
        );
      }
      if (!trabajo && !this.detenido) await this.esperar(espera);
    }
  }

  private esperar(milisegundos: number): Promise<void> {
    return new Promise((resolver) => {
      const finalizar = () => {
        clearTimeout(temporizador);
        this.despertar = undefined;
        resolver();
      };
      const temporizador = setTimeout(finalizar, milisegundos);
      this.despertar = finalizar;
    });
  }

  async reservar(): Promise<ReservaPublicacion | null> {
    const token = randomUUID();
    // Un único statement: la transacción implícita termina antes del envío AMQP.
    const filas = await this.prisma.$queryRaw<ReservaPublicacion[]>`
      WITH pendiente AS (
        SELECT "id" FROM "audit_outbox"
        WHERE "fechaPublicacion" IS NULL
          AND "proximoIntentoPublicacion" <= clock_timestamp()
          AND ("reservaPublicacionHasta" IS NULL OR "reservaPublicacionHasta" <= clock_timestamp())
        ORDER BY "proximoIntentoPublicacion", "fechaCreacion", "id"
        LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE "audit_outbox" AS evento SET
        "tokenPublicacion" = ${token}::uuid,
        "reservaPublicacionHasta" = clock_timestamp() + ${TIEMPO_RESERVA_MS} * interval '1 millisecond',
        "intentosPublicacion" = LEAST(evento."intentosPublicacion"::bigint + 1, 2147483647)::integer,
        "proximoIntentoPublicacion" = clock_timestamp() + (
          ${TIEMPO_RESERVA_MS} + LEAST(60000,
            1000 * power(2, LEAST(evento."intentosPublicacion", 6)) * ${1 + Math.random() * 0.2}
          )
        ) * interval '1 millisecond'
      FROM pendiente WHERE evento."id" = pendiente."id"
      RETURNING evento.*`;
    return filas[0] ?? null;
  }

  async confirmar(reserva: ReservaPublicacion): Promise<boolean> {
    const modificadas = await this.prisma.$executeRaw`
      UPDATE "audit_outbox" SET "fechaPublicacion" = clock_timestamp(),
        "tokenPublicacion" = NULL, "reservaPublicacionHasta" = NULL, "ultimoErrorPublicacion" = NULL
      WHERE "id" = ${reserva.id}::uuid AND "fechaPublicacion" IS NULL
        AND "tokenPublicacion" = ${reserva.tokenPublicacion}::uuid
        AND "reservaPublicacionHasta" > clock_timestamp()`;
    return modificadas === 1;
  }

  private async aplazar(
    reserva: ReservaPublicacion,
    error: unknown,
  ): Promise<void> {
    const espera = esperaPublicacion(reserva.intentosPublicacion);
    await this.prisma.$executeRaw`
      UPDATE "audit_outbox" SET "tokenPublicacion" = NULL, "reservaPublicacionHasta" = NULL,
        "proximoIntentoPublicacion" = clock_timestamp() + ${espera} * interval '1 millisecond',
        "ultimoErrorPublicacion" = ${codigoFallo(error)}
      WHERE "id" = ${reserva.id}::uuid AND "fechaPublicacion" IS NULL
        AND "tokenPublicacion" = ${reserva.tokenPublicacion}::uuid
        AND "reservaPublicacionHasta" > clock_timestamp()`;
  }

  async procesarSiguiente(): Promise<boolean> {
    if (
      this.detenido ||
      this.procesando ||
      !this.transporte.configuracion.habilitado
    )
      return false;
    this.procesando = true;
    try {
      await this.transporte.preparar();
      if (this.detenido) return false;
      const reserva = await this.reservar();
      if (!reserva || this.detenido) return false;
      try {
        await this.transporte.publicar(reserva.evento);
      } catch (error) {
        try { await this.aplazar(reserva, error); }
        finally { this.observabilidad?.publicacion('fallo', reserva.evento); }
        this.logger.warn(
          `Publicación de auditoría pendiente: ${codigoFallo(error)}.`,
        );
        return true;
      }
      // Un fallo SQL de marcado queda incierto: no sobrescribir un posible commit.
      if (!this.detenido) {
        try {
          const confirmada = await this.confirmar(reserva);
          this.observabilidad?.publicacion(confirmada ? 'confirmado' : 'marcado_incierto', reserva.evento);
        } catch (error) {
          this.observabilidad?.publicacion('marcado_incierto', reserva.evento);
          throw error;
        }
      } else this.observabilidad?.publicacion('marcado_incierto', reserva.evento);
      return true;
    } finally {
      this.procesando = false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    this.despertar?.();
    this.transporte.onModuleDestroy();
    if (this.ciclo) {
      let temporizador: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([
        this.ciclo,
        new Promise<void>((resolver) => {
          temporizador = setTimeout(resolver, 1000);
        }),
      ]);
      clearTimeout(temporizador);
    }
  }
}
