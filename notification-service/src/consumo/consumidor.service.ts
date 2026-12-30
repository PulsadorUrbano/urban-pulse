import { setTimeout as esperar } from 'node:timers/promises';
import { Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { connect } from 'amqplib';
import type { ChannelModel, ConfirmChannel, ConsumeMessage } from 'amqplib';
import type { ConfiguracionConsumo } from '../configuracion/entorno.js';
import { ErrorEventoInvalido, leerEvento } from './evento.js';
import type { ProcesadorEventosService } from './procesador-eventos.service.js';
import {
  COLA_EVENTOS,
  COLA_FALLIDOS,
  COLA_REINTENTOS,
  declararTopologia,
  ESPERA_REINTENTO_MS,
  MAX_REINTENTOS,
} from './topologia.js';

const CABECERA_INTENTO = 'x-notifications-intento';
const CABECERA_CODIGO = 'x-notifications-codigo';
const TIEMPO_CONEXION_MS = 5000;
const TIEMPO_CIERRE_MS = 5000;
const ESPERA_RECONEXION_MAXIMA_MS = 60_000;

export class ConsumidorService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ConsumidorService.name);
  private readonly parada = new AbortController();
  private ciclo?: Promise<void>;
  private conexion?: ChannelModel;
  private canal?: ConfirmChannel;
  private entregaActual?: Promise<void>;
  private fallosSeguidos = 0;

  constructor(
    private readonly procesador: Pick<ProcesadorEventosService, 'procesar'>,
    private readonly configuracion: ConfiguracionConsumo,
    private readonly esperaReintentoMs = ESPERA_REINTENTO_MS,
  ) {}

  onApplicationBootstrap(): void {
    // No se espera a la conexión: RabbitMQ caído no impide arrancar el servicio.
    if (this.configuracion.habilitado) this.ciclo = this.mantenerConexion();
  }

  async onModuleDestroy(): Promise<void> {
    this.parada.abort();
    // Deja terminar el evento en curso. Si no llega a confirmarse, RabbitMQ lo reentrega.
    await Promise.race([this.entregaActual, esperar(TIEMPO_CIERRE_MS, undefined, { ref: false })]);
    // Cerrar antes el canal asegura que RabbitMQ aplica la última confirmación.
    if (this.canal) await cerrar(this.canal);
    if (this.conexion) await cerrar(this.conexion);
    await this.ciclo;
  }

  private async mantenerConexion(): Promise<void> {
    while (!this.parada.signal.aborted) {
      // El error de amqplib no se registra: podría incluir la URL con credenciales.
      await this.consumirHastaDesconexion().catch(() => undefined);
      if (this.parada.signal.aborted) return;
      const espera = Math.min(1000 * 2 ** this.fallosSeguidos++, ESPERA_RECONEXION_MAXIMA_MS);
      this.logger.warn(`RabbitMQ no está disponible. Nuevo intento en ${espera / 1000} s.`);
      await esperar(espera, undefined, { signal: this.parada.signal }).catch(() => undefined);
    }
  }

  private async consumirHastaDesconexion(): Promise<void> {
    const conexion = await connect(this.configuracion.url, { timeout: TIEMPO_CONEXION_MS });
    this.conexion = conexion;
    const desconexion = new Promise<void>((resolver) => conexion.once('close', () => resolver()));
    // Tras un error, amqplib emite siempre 'close'; sin este oyente terminaría el proceso.
    conexion.on('error', () => undefined);

    try {
      await this.consumir(conexion);
      this.fallosSeguidos = 0;
      this.logger.log('Consumidor de eventos conectado.');
      if (!this.parada.signal.aborted) await desconexion;
    } finally {
      await cerrar(conexion);
    }
  }

  private async consumir(conexion: ChannelModel): Promise<void> {
    const canal = await conexion.createConfirmChannel();
    this.canal = canal;
    canal.on('error', () => undefined);
    canal.on('close', () => void cerrar(conexion));
    await declararTopologia(canal, this.esperaReintentoMs);
    await canal.prefetch(1);
    await canal.consume(COLA_EVENTOS, (mensaje) => {
      // Un mensaje nulo indica que RabbitMQ ha cancelado el consumo.
      if (!mensaje) return void cerrar(conexion);
      if (this.parada.signal.aborted) return;
      this.entregaActual = this.recibir(canal, mensaje).catch(() => cerrar(conexion));
    });
  }

  /** Confirma el mensaje solo cuando está procesado o guardado en otra cola. */
  private async recibir(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void> {
    try {
      await this.procesador.procesar(leerEvento(mensaje.content));
    } catch (error) {
      await this.apartar(canal, mensaje, error);
    }
    canal.ack(mensaje);
  }

  private async apartar(
    canal: ConfirmChannel,
    mensaje: ConsumeMessage,
    error: unknown,
  ): Promise<void> {
    const intento = leerIntento(mensaje);
    const invalido = error instanceof ErrorEventoInvalido;
    if (!invalido && intento < MAX_REINTENTOS) {
      await publicar(canal, COLA_REINTENTOS, mensaje, { [CABECERA_INTENTO]: intento + 1 });
      return;
    }
    const codigo = invalido ? 'EVENTO_INVALIDO' : 'REINTENTOS_AGOTADOS';
    // Sin contador: si se devuelve a la cola de eventos, empieza de nuevo.
    await publicar(canal, COLA_FALLIDOS, mensaje, { [CABECERA_CODIGO]: codigo });
    this.logger.warn(`Evento guardado en ${COLA_FALLIDOS}: ${codigo}.`);
  }
}

async function cerrar(recurso: ChannelModel | ConfirmChannel): Promise<void> {
  try {
    await recurso.close();
  } catch {
    // Falla si ya estaba cerrado, que es el resultado buscado.
  }
}

function leerIntento(mensaje: ConsumeMessage): number {
  const valor: unknown = mensaje.properties.headers?.[CABECERA_INTENTO];
  return typeof valor === 'number' && Number.isInteger(valor) && valor > 0 ? valor : 0;
}

/** Copia el mensaje a otra cola y espera a que RabbitMQ confirme que lo ha guardado. */
function publicar(
  canal: ConfirmChannel,
  cola: string,
  mensaje: ConsumeMessage,
  headers: Record<string, string | number>,
): Promise<void> {
  const { contentType, contentEncoding, messageId, correlationId, type } = mensaje.properties;
  return new Promise((resolver, rechazar) => {
    // Si la cola no existe, RabbitMQ devuelve el mensaje antes de confirmarlo.
    let devuelto = false;
    const alDevolver = () => {
      devuelto = true;
    };
    canal.once('return', alDevolver);
    canal.sendToQueue(
      cola,
      mensaje.content,
      {
        persistent: true,
        mandatory: true,
        contentType,
        contentEncoding,
        messageId,
        correlationId,
        type,
        headers,
      },
      (error: unknown) => {
        canal.off('return', alDevolver);
        if (error || devuelto) rechazar(new Error('RabbitMQ no ha guardado el mensaje.'));
        else resolver();
      },
    );
  });
}
