import type { Aviso } from '../generated/prisma/client.js';
import type { PrismaService } from '../persistencia/prisma.service.js';

/** Otra instancia se ha quedado con el aviso: esta no debe enviar ni anotar nada más. */
export class ErrorReservaPerdida extends Error {}

/**
 * Reserva de un aviso mientras se envía. Se renueva sola, así que dura lo que dure el envío,
 * y si el servicio cae, vence y otra instancia lo retoma.
 * El número de intento identifica al propietario: cada reserva lo aumenta.
 */
export class Reserva {
  private renovacion: Promise<unknown> = Promise.resolve();
  private readonly temporizador: NodeJS.Timeout;

  private constructor(
    private readonly prisma: PrismaService,
    private readonly avisoId: string,
    readonly intento: number,
    private readonly duracionMs: number,
  ) {
    this.temporizador = setInterval(() => {
      // Si falla, se comprueba de nuevo antes del siguiente móvil y al anotar el resultado.
      this.renovacion = this.renovar().catch(() => undefined);
    }, duracionMs / 3);
  }

  /** Devuelve null si el aviso ya no está disponible. */
  static async tomar(prisma: PrismaService, aviso: Aviso, duracionMs: number): Promise<Reserva | null> {
    const intento = aviso.attempts + 1;
    const { count } = await prisma.aviso.updateMany({
      where: {
        id: aviso.id,
        status: 'pendiente',
        attempts: aviso.attempts,
        nextAttemptAt: { lte: new Date() },
      },
      data: { attempts: intento, nextAttemptAt: new Date(Date.now() + duracionMs) },
    });
    return count === 0 ? null : new Reserva(prisma, aviso.id, intento, duracionMs);
  }

  async renovar(): Promise<void> {
    await this.actualizar({ nextAttemptAt: new Date(Date.now() + this.duracionMs) });
  }

  /** Anota el resultado y libera el aviso. */
  async terminar(datos: Partial<Aviso>): Promise<void> {
    await this.soltar();
    await this.actualizar(datos);
  }

  /** Deja de renovar. Espera a la renovación en curso para que no cambie después la fecha. */
  async soltar(): Promise<void> {
    clearInterval(this.temporizador);
    await this.renovacion;
  }

  private async actualizar(datos: Partial<Aviso>): Promise<void> {
    const { count } = await this.prisma.aviso.updateMany({
      where: { id: this.avisoId, status: 'pendiente', attempts: this.intento },
      data: datos,
    });
    if (count === 0) throw new ErrorReservaPerdida();
  }
}
