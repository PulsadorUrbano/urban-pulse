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
import { calcularSiguienteIntento, esReciboTemporal } from './reintentos.js';
import { ErrorReservaPerdida, Reserva } from './reserva.js';

const AVISOS_POR_RONDA = 50;
/** Si el servicio cae a mitad de un envío, el aviso se retoma al pasar este tiempo. */
const RESERVA_MS = 60_000;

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
    private readonly reservaMs = RESERVA_MS,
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
    const reserva = await Reserva.tomar(this.prisma, aviso, this.reservaMs);
    if (!reserva) return;
    try {
      await reserva.terminar(await this.intentar(aviso, reserva, consultas));
    } catch (error) {
      if (!(error instanceof ErrorReservaPerdida)) throw error;
      this.logger.warn(`Aviso ${aviso.id} por ${aviso.channel}: lo ha retomado otra instancia.`);
    } finally {
      await reserva.soltar();
    }
  }

  /** Devuelve el resultado que hay que anotar en el aviso. */
  private async intentar(
    aviso: Aviso,
    reserva: Reserva,
    consultas: Map<string, Promise<Destinatarios>>,
  ): Promise<Partial<Aviso>> {
    try {
      const providerId = await this.enviar(aviso, reserva, consultas);
      return { status: 'enviado', sentAt: new Date(), providerId, lastError: null };
    } catch (error) {
      if (error instanceof ErrorReservaPerdida) throw error;
      const siguiente =
        error instanceof ErrorSinDestino ? null : calcularSiguienteIntento(reserva.intento);
      const lastError = leerCodigo(error).slice(0, 64);
      this.logger.warn(
        `Aviso ${aviso.id} por ${aviso.channel}: ${lastError}. ${siguiente ? 'Se reintentará' : 'No se reintentará'}.`,
      );
      return siguiente
        ? { status: 'pendiente', lastError, nextAttemptAt: siguiente }
        : { status: 'fallido', lastError };
    }
  }

  private async enviar(
    aviso: Aviso,
    reserva: Reserva,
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
    await this.enviarPush(aviso, reserva, title, persona);
    return null;
  }

  private async enviarPush(
    aviso: Aviso,
    reserva: Reserva,
    title: string,
    { pushTokens }: Destinatario,
  ): Promise<void> {
    const anteriores = await this.prisma.envioPush.findMany({
      where: { avisoId: aviso.id },
      orderBy: { attempt: 'asc' },
    });
    // Queda el último envío a cada móvil.
    const ultimos = new Map(anteriores.map((envio) => [envio.deviceHash, envio]));
    let hayEnviados = false;
    const { tema, mensaje } = prepararTexto(aviso.type, title);
    const contenido = { titulo: tema, texto: mensaje, incidentId: aviso.incidentId };

    let fallo: unknown;
    for (const token of pushTokens) {
      const deviceHash = calcularHuella(token);
      const ultimo = ultimos.get(deviceHash);
      // En un reintento solo se repiten los móviles sin envío o con un recibo de error temporal.
      if (ultimo && !(ultimo.status === 'fallido' && esReciboTemporal(ultimo.lastError))) {
        hayEnviados = true;
        continue;
      }
      await reserva.renovar();
      try {
        const id = await this.push.enviar(token, contenido);
        await this.prisma.envioPush.create({
          data: { id, avisoId: aviso.id, deviceHash, attempt: (ultimo?.attempt ?? 0) + 1 },
        });
        hayEnviados = true;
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
    if (!hayEnviados) throw new ErrorSinDestino('SIN_MOVILES');
  }
}
