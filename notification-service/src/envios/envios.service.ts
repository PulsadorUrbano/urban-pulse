import { Logger } from '@nestjs/common';
import type { BackendService, Destinatario, Destinatarios } from '../backend/backend.service.js';
import type { CorreoService } from '../correo/correo.service.js';
import { prepararTexto } from '../correo/textos.js';
import { ErrorConCodigo, leerCodigo } from '../error-con-codigo.js';
import type { Aviso, CanalAviso } from '../generated/prisma/client.js';
import type { PrismaService } from '../persistencia/prisma.service.js';
import { MOVIL_NO_REGISTRADO } from '../push/push.service.js';
import type { PushService } from '../push/push.service.js';
import { calcularHuella } from './huella.js';

const AVISOS_POR_RONDA = 50;
const MINUTO_MS = 60_000;
/** Espera tras cada intento. El último no tiene: si falla, el aviso queda como fallido. */
const ESPERAS_MS = [1, 5, 30, 120, 360].map((minutos) => minutos * MINUTO_MS);
export const MAX_INTENTOS = ESPERAS_MS.length + 1;

/** Ya no hay a quién enviar el aviso: repetirlo no sirve de nada. */
class ErrorSinDestino extends ErrorConCodigo {
  constructor(codigo: string) {
    super('El aviso ya no tiene destino', codigo);
  }
}

export class EnviosService {
  private readonly logger = new Logger(EnviosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly backend: BackendService,
    private readonly correo: CorreoService,
    private readonly push: PushService,
  ) {}

  /** Envía los avisos pendientes de un canal a los que ya les toca. Un fallo no detiene los demás. */
  async enviarPendientes(canal: CanalAviso, parada?: AbortSignal): Promise<void> {
    const avisos = await this.prisma.aviso.findMany({
      where: {
        status: 'pendiente',
        channel: canal,
        nextAttemptAt: { lte: new Date() },
      },
      orderBy: { nextAttemptAt: 'asc' },
      take: AVISOS_POR_RONDA,
    });
    // Un alta genera un aviso por cada persona de la plantilla: se consulta una sola vez.
    const consultas = new Map<string, Promise<Destinatarios>>();
    for (const aviso of avisos) {
      if (parada?.aborted) return;
      await this.procesar(aviso, consultas);
    }
  }

  private async procesar(
    aviso: Aviso,
    consultas: Map<string, Promise<Destinatarios>>,
  ): Promise<void> {
    const intento = aviso.attempts + 1;
    // Reservarlo antes de enviar evita que otra instancia lo envíe a la vez y hace que,
    // si el servicio se detiene a mitad, el aviso se recupere al pasar la espera.
    const { count } = await this.prisma.aviso.updateMany({
      where: { id: aviso.id, status: 'pendiente', attempts: aviso.attempts },
      data: {
        attempts: intento,
        nextAttemptAt: new Date(Date.now() + (ESPERAS_MS[intento - 1] ?? ESPERAS_MS.at(-1)!)),
      },
    });
    if (count === 0) return;

    let providerId: string | null;
    try {
      providerId = await this.enviar(aviso, consultas);
    } catch (error) {
      const definitivo = error instanceof ErrorSinDestino || intento >= MAX_INTENTOS;
      const lastError = leerCodigo(error).slice(0, 64);
      await this.prisma.aviso.update({
        where: { id: aviso.id },
        data: { lastError, status: definitivo ? 'fallido' : 'pendiente' },
      });
      this.logger.warn(
        `Aviso ${aviso.id} por ${aviso.channel}: ${lastError}. ${definitivo ? 'No se reintentará' : 'Se reintentará'}.`,
      );
      return;
    }
    await this.prisma.aviso.update({
      where: { id: aviso.id },
      data: { status: 'enviado', sentAt: new Date(), providerId, lastError: null },
    });
  }

  private async enviar(
    aviso: Aviso,
    consultas: Map<string, Promise<Destinatarios>>,
  ): Promise<string | null> {
    const { incidentId, type, userId, channel } = aviso;
    const technicianId = type === 'asignada' ? userId : undefined;
    const clave = [incidentId, type, technicianId].join();
    let consulta = consultas.get(clave);
    if (!consulta) {
      consulta = this.backend.consultarDestinatarios({ incidentId, tipo: type, technicianId });
      consultas.set(clave, consulta);
    }
    const { title, recipients } = await consulta;
    // Puede faltar si se ha desactivado su cuenta o se ha asignado a otro técnico.
    const persona = recipients.find((destinatario) => destinatario.userId === userId);
    if (!persona) throw new ErrorSinDestino('SIN_DESTINATARIO');

    if (channel === 'correo') return this.correo.enviar(type, title, persona.email);
    await this.enviarPush(aviso, title, persona);
    return null;
  }

  private async enviarPush(aviso: Aviso, title: string, { pushTokens }: Destinatario): Promise<void> {
    const anteriores = await this.prisma.envioPush.findMany({
      where: { avisoId: aviso.id },
      select: { deviceHash: true },
    });
    const enviados = new Set(anteriores.map(({ deviceHash }) => deviceHash));
    const { tema, mensaje } = prepararTexto(aviso.type, title);
    const contenido = { titulo: tema, texto: mensaje, incidentId: aviso.incidentId };

    let fallo: unknown;
    for (const token of pushTokens) {
      const deviceHash = calcularHuella(token);
      // En un reintento, los móviles que ya lo recibieron se saltan.
      if (enviados.has(deviceHash)) continue;
      try {
        const id = await this.push.enviar(token, contenido);
        await this.prisma.envioPush.create({ data: { id, avisoId: aviso.id, deviceHash } });
        enviados.add(deviceHash);
      } catch (error) {
        if (leerCodigo(error) !== MOVIL_NO_REGISTRADO) {
          fallo = error;
          continue;
        }
        // Si no se puede eliminar, se reintenta después: los demás móviles deben recibir su push.
        await this.backend.eliminarTokenPush(token).catch((errorBackend: unknown) => {
          fallo = errorBackend;
        });
      }
    }
    if (fallo) throw fallo;
    if (enviados.size === 0) throw new ErrorSinDestino('SIN_MOVILES');
  }
}
