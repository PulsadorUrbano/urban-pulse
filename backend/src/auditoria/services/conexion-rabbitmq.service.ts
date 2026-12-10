import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { connect } from 'amqplib';
import type { ChannelModel, ConfirmChannel } from 'amqplib';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  CLAVE_AUDITORIA,
  COLA_AUDITORIA,
  configurarPublicador,
  ErrorPublicacion,
  EXCHANGE_AUDITORIA,
  TIEMPO_CONEXION_MS,
  TIEMPO_CONFIRMACION_MS,
} from '../configuracion/publicador-auditoria.js';

interface SesionRabbit {
  conexion: ChannelModel;
  canal: ConfirmChannel;
  controlador: AbortController;
}

@Injectable()
export class ConexionRabbitmqService implements OnModuleDestroy {
  readonly configuracion;
  private sesion?: SesionRabbit;
  private apertura?: Promise<void>;
  private controladorApertura?: AbortController;
  private cerrado = false;
  private enviando = false;

  constructor(@Inject(ConfigService) configuracion: ConfigService) {
    this.configuracion = configurarPublicador((clave) =>
      configuracion.get<unknown>(clave),
    );
  }

  async preparar(): Promise<void> {
    if (this.cerrado || !this.configuracion.habilitado)
      throw new ErrorPublicacion('CERRADO');
    if (this.sesion) return;
    if (this.apertura) return this.apertura;
    this.apertura = this.abrir();
    try {
      await this.apertura;
    } finally {
      this.apertura = undefined;
    }
  }

  private async abrir(): Promise<void> {
    const controlador = new AbortController();
    this.controladorApertura = controlador;
    let conexion: ChannelModel | undefined;
    const cancelado = new Promise<never>((_, rechazar) => {
      controlador.signal.addEventListener(
        'abort',
        () => rechazar(new ErrorPublicacion('CONEXION')),
        { once: true },
      );
    });
    const temporizador = setTimeout(
      () => controlador.abort(),
      TIEMPO_CONEXION_MS,
    );
    const establecer = async () => {
      conexion = await connect(this.configuracion.url, {
        timeout: TIEMPO_CONEXION_MS,
        signal: controlador.signal,
      });
      // El AbortSignal también destruye el socket de una apertura tardía.
      conexion.on('error', () => controlador.abort());
      conexion.on('close', () => controlador.abort());
      if (controlador.signal.aborted || this.cerrado) {
        void conexion.close().catch(() => undefined);
        throw new ErrorPublicacion('CERRADO');
      }
      const canal = await conexion.createConfirmChannel();
      canal.on('error', () => controlador.abort());
      canal.on('close', () => controlador.abort());
      await canal.assertExchange(EXCHANGE_AUDITORIA, 'direct', {
        durable: true,
        autoDelete: false,
      });
      await canal.assertQueue(COLA_AUDITORIA, {
        durable: true,
        exclusive: false,
        autoDelete: false,
        arguments: { 'x-queue-type': 'classic' },
      });
      await canal.bindQueue(
        COLA_AUDITORIA,
        EXCHANGE_AUDITORIA,
        CLAVE_AUDITORIA,
      );
      if (controlador.signal.aborted || this.cerrado)
        throw new ErrorPublicacion('CERRADO');
      const sesion = { conexion, canal, controlador };
      this.sesion = sesion;
      controlador.signal.addEventListener(
        'abort',
        () => {
          if (this.sesion === sesion) this.sesion = undefined;
        },
        { once: true },
      );
    };
    try {
      await Promise.race([establecer(), cancelado]);
    } catch {
      controlador.abort();
      if (conexion) void conexion.close().catch(() => undefined);
      throw new ErrorPublicacion(this.cerrado ? 'CERRADO' : 'CONEXION');
    } finally {
      clearTimeout(temporizador);
      if (this.controladorApertura === controlador)
        this.controladorApertura = undefined;
    }
  }

  async publicar(evento: Prisma.JsonValue): Promise<void> {
    if (this.enviando) throw new ErrorPublicacion('OCUPADO');
    this.enviando = true;
    try {
      await this.preparar();
      const sesion = this.sesion;
      if (!sesion) throw new ErrorPublicacion('CONEXION');
      if (
        !evento ||
        typeof evento !== 'object' ||
        Array.isArray(evento) ||
        typeof evento.eventId !== 'string' ||
        typeof evento.correlationId !== 'string' ||
        typeof evento.action !== 'string'
      )
        throw new ErrorPublicacion('EVENTO_INVALIDO');
      const cuerpo = Buffer.from(JSON.stringify(evento), 'utf8');
      if (cuerpo.length > 65536) throw new ErrorPublicacion('EVENTO_INVALIDO');
      await this.confirmar(
        sesion,
        cuerpo,
        evento.eventId,
        evento.correlationId,
        evento.action,
      );
    } finally {
      this.enviando = false;
    }
  }

  private confirmar(
    sesion: SesionRabbit,
    cuerpo: Buffer,
    id: string,
    correlacion: string,
    accion: string,
  ): Promise<void> {
    const { canal, controlador } = sesion;
    return new Promise<void>((resolver, rechazar) => {
      let terminado = false;
      let confirmado = false;
      let drenado = true;
      let publicado = false;
      const finalizar = (error?: ErrorPublicacion) => {
        if (terminado) return;
        terminado = true;
        clearTimeout(temporizador);
        canal.off('return', devuelto);
        canal.off('drain', drenar);
        controlador.signal.removeEventListener('abort', interrumpido);
        if (error) {
          // Un canal con resultado incierto no se reutiliza para otro mensaje.
          controlador.abort();
          rechazar(error);
        } else resolver();
      };
      const comprobar = () => {
        if (publicado && confirmado && drenado) finalizar();
      };
      const devuelto = () => finalizar(new ErrorPublicacion('SIN_DESTINO'));
      const interrumpido = () =>
        finalizar(new ErrorPublicacion('CONFIRMACION_INCIERTA'));
      const drenar = () => {
        drenado = true;
        comprobar();
      };
      const temporizador = setTimeout(
        () => finalizar(new ErrorPublicacion('CONFIRMACION_INCIERTA')),
        TIEMPO_CONFIRMACION_MS,
      );
      canal.on('return', devuelto);
      canal.on('drain', drenar);
      controlador.signal.addEventListener('abort', interrumpido, {
        once: true,
      });
      if (controlador.signal.aborted) {
        interrumpido();
        return;
      }
      try {
        drenado = canal.publish(
          EXCHANGE_AUDITORIA,
          CLAVE_AUDITORIA,
          cuerpo,
          {
            mandatory: true,
            persistent: true,
            contentType: 'application/json',
            contentEncoding: 'utf-8',
            messageId: id,
            correlationId: correlacion,
            type: accion,
          },
          (error: unknown) => {
            if (error) finalizar(new ErrorPublicacion('NACK'));
            else {
              confirmado = true;
              comprobar();
            }
          },
        );
        publicado = true;
        comprobar();
      } catch {
        interrumpido();
      }
    });
  }

  onModuleDestroy(): void {
    this.cerrado = true;
    this.controladorApertura?.abort();
    const sesion = this.sesion;
    this.sesion = undefined;
    if (sesion) {
      // Cancelar el socket acota también un cierre con el broker bloqueado.
      sesion.controlador.abort();
      void sesion.conexion.close().catch(() => undefined);
    }
  }
}
