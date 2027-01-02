import { Inject, Injectable } from '@nestjs/common';
import type { Aviso } from '../generated/prisma/client.js';
import { PrismaService } from '../persistencia/prisma.service.js';

export type AvisoNuevo = Pick<Aviso, 'type' | 'userId' | 'channel'>;

@Injectable()
export class RegistroEventosService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Evita preparar los avisos de un evento repetido; la garantía la da `registrar`. */
  async estaRegistrado(eventId: string): Promise<boolean> {
    return (await this.prisma.eventoProcesado.findUnique({ where: { eventId } })) !== null;
  }

  /**
   * Guarda el evento y sus avisos en la misma transacción.
   * Devuelve false, sin guardar nada, si el evento ya estaba registrado.
   */
  async registrar(
    { eventId, incidentId }: { eventId: string; incidentId: string },
    avisos: readonly AvisoNuevo[],
  ): Promise<boolean> {
    return this.prisma.$transaction(async (transaccion) => {
      // Con dos entregas simultáneas, PostgreSQL hace esperar a la segunda hasta que
      // termina la primera, y entonces no inserta nada.
      const { count } = await transaccion.eventoProcesado.createMany({
        data: [{ eventId }],
        skipDuplicates: true,
      });
      if (count === 0) return false;

      await transaccion.aviso.createMany({
        data: avisos.map(({ type, userId, channel }) => ({
          eventId,
          incidentId,
          type,
          userId,
          channel,
        })),
      });
      return true;
    });
  }
}
