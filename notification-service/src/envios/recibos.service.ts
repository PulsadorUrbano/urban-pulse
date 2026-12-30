import { Logger } from '@nestjs/common';
import type { BackendService } from '../backend/backend.service.js';
import { leerCodigo } from '../error-con-codigo.js';
import type { Aviso, EnvioPush } from '../generated/prisma/client.js';
import type { PrismaService } from '../persistencia/prisma.service.js';
import { MOVIL_NO_REGISTRADO } from '../push/push.service.js';
import type { PushService, Recibo } from '../push/push.service.js';
import { calcularHuella } from './huella.js';

const RECIBOS_POR_RONDA = 300;
/** Expo recomienda esperar 15 minutos y borra los recibos a las 24 horas. */
export const ESPERA_RECIBO_MS = 15 * 60_000;
const CADUCIDAD_RECIBO_MS = 24 * 60 * 60_000;

export class RecibosService {
  private readonly logger = new Logger(RecibosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly backend: BackendService,
    private readonly push: PushService,
    private readonly esperaReciboMs = ESPERA_RECIBO_MS,
  ) {}

  /** Anota qué ha pasado con cada push y retira los móviles que ya no existen. */
  async revisar(): Promise<void> {
    const envios = await this.prisma.envioPush.findMany({
      where: { status: 'pendiente', createdAt: { lte: new Date(Date.now() - this.esperaReciboMs) } },
      include: { aviso: true },
      orderBy: { createdAt: 'asc' },
      take: RECIBOS_POR_RONDA,
    });
    if (envios.length === 0) return;

    const recibos = await this.push.consultarRecibos(envios.map(({ id }) => id));
    for (const envio of envios) {
      const caducado = Date.now() - envio.createdAt.getTime() > CADUCIDAD_RECIBO_MS;
      const recibo =
        recibos.get(envio.id) ??
        (caducado ? ({ aceptado: false, codigo: 'RECIBO_CADUCADO' } as const) : undefined);
      if (!recibo) continue;
      try {
        await this.anotar(envio, recibo);
      } catch (error) {
        // Sigue pendiente: se volverá a consultar en la próxima revisión.
        this.logger.warn(`Recibo del aviso ${envio.avisoId}: ${leerCodigo(error)}.`);
      }
    }
  }

  private async anotar(envio: EnvioPush & { aviso: Aviso }, recibo: Recibo): Promise<void> {
    if (!recibo.aceptado) {
      if (recibo.codigo === MOVIL_NO_REGISTRADO) await this.eliminarMovil(envio);
      this.logger.warn(`Push del aviso ${envio.avisoId} sin entregar: ${recibo.codigo}.`);
    }
    await this.prisma.envioPush.update({
      where: { id: envio.id },
      data: recibo.aceptado
        ? { status: 'aceptado' }
        : { status: 'fallido', lastError: recibo.codigo },
    });
  }

  /** El recibo no indica el token: se busca entre los de esa persona por su huella. */
  private async eliminarMovil({ aviso, deviceHash }: EnvioPush & { aviso: Aviso }): Promise<void> {
    const { recipients } = await this.backend.consultarDestinatarios({
      incidentId: aviso.incidentId,
      tipo: aviso.type,
    });
    const token = recipients
      .find(({ userId }) => userId === aviso.userId)
      ?.pushTokens.find((candidato) => calcularHuella(candidato) === deviceHash);
    if (token) await this.backend.eliminarTokenPush(token);
  }
}
