import { Logger } from '@nestjs/common';
import type { BackendService } from '../backend/backend.service.js';
import { leerCodigo } from '../error-con-codigo.js';
import type { Aviso, EnvioPush } from '../generated/prisma/client.js';
import type { PrismaService } from '../persistencia/prisma.service.js';
import { MOVIL_NO_REGISTRADO } from '../push/push.service.js';
import type { PushService, Recibo } from '../push/push.service.js';
import { calcularHuella } from './huella.js';
import { calcularSiguienteIntento, esReciboTemporal } from './reintentos.js';

const RECIBOS_POR_RONDA = 300;
/** Expo recomienda esperar 15 minutos y borra los recibos a las 24 horas. */
export const ESPERA_RECIBO_MS = 15 * 60_000;
const CADUCIDAD_RECIBO_MS = 24 * 60 * 60_000;

interface Resultado {
  readonly envio: EnvioPush;
  readonly recibo: Recibo;
}

interface Revision {
  readonly aviso: Aviso;
  readonly resultados: Resultado[];
}

export class RecibosService {
  private readonly logger = new Logger(RecibosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly backend: BackendService,
    private readonly push: PushService,
    private readonly esperaReciboMs = ESPERA_RECIBO_MS,
  ) {}

  /** Anota qué ha pasado con cada push, retira los móviles que ya no existen y programa reintentos. */
  async revisar(): Promise<void> {
    const envios = await this.prisma.envioPush.findMany({
      where: {
        status: 'pendiente',
        createdAt: { lte: new Date(Date.now() - this.esperaReciboMs) },
        // Mientras el aviso se está enviando o reintentando, sus recibos esperan.
        aviso: { status: { not: 'pendiente' } },
      },
      include: { aviso: true },
      orderBy: { createdAt: 'asc' },
      take: RECIBOS_POR_RONDA,
    });
    if (envios.length === 0) return;

    const recibos = await this.push.consultarRecibos(envios.map(({ id }) => id));
    // Los recibos de un aviso se anotan juntos: un solo reintento cubre todos sus móviles.
    const porAviso = new Map<string, Revision>();
    for (const envio of envios) {
      const caducado = Date.now() - envio.createdAt.getTime() > CADUCIDAD_RECIBO_MS;
      const recibo =
        recibos.get(envio.id) ??
        (caducado ? ({ aceptado: false, codigo: 'RECIBO_CADUCADO' } as const) : undefined);
      if (!recibo) continue;
      const revision = porAviso.get(envio.avisoId) ?? { aviso: envio.aviso, resultados: [] };
      revision.resultados.push({ envio, recibo });
      porAviso.set(envio.avisoId, revision);
    }

    for (const { aviso, resultados } of porAviso.values()) {
      try {
        await this.anotar(aviso, await this.retirarMoviles(aviso, resultados));
      } catch (error) {
        // Siguen pendientes: se volverán a consultar en la próxima revisión.
        this.avisarFallo(aviso, error);
      }
    }
  }

  /** Devuelve los resultados que ya se pueden anotar: todos, salvo los móviles sin eliminar. */
  private async retirarMoviles(aviso: Aviso, resultados: readonly Resultado[]): Promise<Resultado[]> {
    const listos: Resultado[] = [];
    for (const resultado of resultados) {
      const { envio, recibo } = resultado;
      try {
        if (!recibo.aceptado && recibo.codigo === MOVIL_NO_REGISTRADO) {
          await this.eliminarMovil(aviso, envio.deviceHash);
        }
        listos.push(resultado);
      } catch (error) {
        this.avisarFallo(aviso, error);
      }
    }
    return listos;
  }

  private async anotar(aviso: Aviso, resultados: readonly Resultado[]): Promise<void> {
    if (resultados.length === 0) return;
    const temporal = resultados
      .map(({ recibo }) => (recibo.aceptado ? null : recibo.codigo))
      .find(esReciboTemporal);
    const siguiente = temporal ? calcularSiguienteIntento(aviso.attempts) : null;

    const anotado = await this.prisma.$transaction(async (transaccion) => {
      // Si otra instancia ya lo ha puesto a reintentar, no se cambia nada.
      const { count } = await transaccion.aviso.updateMany({
        where: { id: aviso.id, status: aviso.status, attempts: aviso.attempts },
        data: temporal
          ? {
              lastError: temporal,
              ...(siguiente
                ? { status: 'pendiente', nextAttemptAt: siguiente, sentAt: null }
                : { status: 'fallido' }),
            }
          : { status: aviso.status },
      });
      if (count === 0) return false;
      for (const { envio, recibo } of resultados) {
        await transaccion.envioPush.update({
          where: { id: envio.id },
          data: recibo.aceptado
            ? { status: 'aceptado' }
            : { status: 'fallido', lastError: recibo.codigo },
        });
      }
      return true;
    });
    if (!anotado) return;

    for (const { recibo } of resultados) {
      if (recibo.aceptado) continue;
      const reintento = siguiente && esReciboTemporal(recibo.codigo) ? ' Se reintentará.' : '';
      this.logger.warn(`Push del aviso ${aviso.id} sin entregar: ${recibo.codigo}.${reintento}`);
    }
  }

  /** El recibo no indica el token: se busca entre los de esa persona por su huella. */
  private async eliminarMovil(aviso: Aviso, deviceHash: string): Promise<void> {
    const { recipients } = await this.backend.consultarDestinatarios({
      incidentId: aviso.incidentId,
      tipo: aviso.type,
    });
    const token = recipients
      .find(({ userId }) => userId === aviso.userId)
      ?.pushTokens.find((candidato) => calcularHuella(candidato) === deviceHash);
    if (token) await this.backend.eliminarTokenPush(token);
  }

  private avisarFallo(aviso: Aviso, error: unknown): void {
    this.logger.warn(`Recibo del aviso ${aviso.id}: ${leerCodigo(error)}.`);
  }
}
