import { connect } from 'amqplib';
import type { Channel, ChannelModel, ConfirmChannel, Options } from 'amqplib';
import { COLA, COLA_FALLIDOS, COLA_REINTENTOS, EXCHANGE } from '../configuracion/metadatos.js';

export interface SesionConsumo {
  conexion: ChannelModel;
  principal: Channel;
  reintentos: Channel;
  publicacion: ConfirmChannel;
  controlador: AbortController;
  cerrando?: boolean;
}

export function esperar(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const terminar = () => { clearTimeout(temporizador); signal.removeEventListener('abort', terminar); resolve(); };
    const temporizador = setTimeout(terminar, Math.max(0, ms));
    signal.addEventListener('abort', terminar, { once: true });
    if (signal.aborted) terminar();
  });
}

export class TransporteConsumidorService {
  private apertura?: AbortController;
  private sesion?: SesionConsumo;
  private cerrado = false;
  private turno: Promise<void> = Promise.resolve();
  constructor(readonly url: string) {}

  async abrir(): Promise<SesionConsumo> {
    if (this.cerrado) throw new Error('CERRADO');
    const controlador = new AbortController();
    this.apertura = controlador;
    const cancelar = new Promise<never>((_, rechazar) => controlador.signal.addEventListener('abort', () => rechazar(new Error('CONEXION')), { once: true }));
    const temporizador = setTimeout(() => controlador.abort(), 5000);
    let conexion: ChannelModel | undefined;
    let sesionCreada: SesionConsumo | undefined;
    const establecer = async (): Promise<SesionConsumo> => {
      conexion = await connect(this.url, { timeout: 5000, signal: controlador.signal });
      const fallo = () => controlador.abort();
      const cierre = () => { if (!sesionCreada?.cerrando) fallo(); };
      conexion.on('error', fallo); conexion.on('close', cierre);
      if (controlador.signal.aborted || this.cerrado) { void conexion.close().catch(() => undefined); throw new Error('CERRADO'); }
      const principal = await conexion.createChannel(); principal.on('error', fallo); principal.on('close', cierre);
      const reintentos = await conexion.createChannel(); reintentos.on('error', fallo); reintentos.on('close', cierre);
      const publicacion = await conexion.createConfirmChannel(); publicacion.on('error', fallo); publicacion.on('close', cierre);
      await principal.assertExchange(EXCHANGE, 'direct', { durable: true, autoDelete: false });
      for (const [cola, clave] of [[COLA, 'incident.event'], [COLA_REINTENTOS, 'incident.retry'], [COLA_FALLIDOS, 'incident.failed']]) {
        await principal.assertQueue(cola!, { durable: true, exclusive: false, autoDelete: false, arguments: { 'x-queue-type': 'classic' } });
        await principal.bindQueue(cola!, EXCHANGE, clave!);
      }
      await principal.prefetch(1); await reintentos.prefetch(1);
      if (controlador.signal.aborted || this.cerrado) throw new Error('CERRADO');
      const sesion = { conexion, principal, reintentos, publicacion, controlador };
      sesionCreada = sesion;
      this.sesion = sesion;
      return sesion;
    };
    try { return await Promise.race([establecer(), cancelar]); }
    catch { controlador.abort(); if (conexion) void conexion.close().catch(() => undefined); throw new Error('CONEXION'); }
    finally { clearTimeout(temporizador); if (this.apertura === controlador) this.apertura = undefined; }
  }

  async publicar(sesion: SesionConsumo, clave: string, cuerpo: Buffer, propiedades: Options.Publish): Promise<void> {
    const anterior = this.turno;
    let liberar!: () => void;
    this.turno = new Promise(resolve => { liberar = resolve; });
    await anterior;
    try { await this.confirmar(sesion, clave, cuerpo, propiedades); }
    finally { liberar(); }
  }

  private confirmar(sesion: SesionConsumo, clave: string, cuerpo: Buffer, propiedades: Options.Publish): Promise<void> {
    const { publicacion: canal, controlador } = sesion;
    return new Promise((resolve, reject) => {
      let terminado = false; let publicado = false; let confirmado = false; let drenado = true;
      const terminar = (error?: string) => {
        if (terminado) return; terminado = true;
        clearTimeout(temporizador); canal.off('return', devuelto); canal.off('drain', drenar); controlador.signal.removeEventListener('abort', interrumpido);
        if (error) { controlador.abort(); reject(new Error(error)); } else resolve();
      };
      const comprobar = () => { if (publicado && confirmado && drenado) terminar(); };
      const devuelto = () => terminar('SIN_DESTINO');
      const interrumpido = () => terminar('CONFIRMACION_INCIERTA');
      const drenar = () => { drenado = true; comprobar(); };
      const temporizador = setTimeout(interrumpido, 5000);
      canal.on('return', devuelto); canal.on('drain', drenar); controlador.signal.addEventListener('abort', interrumpido, { once: true });
      if (controlador.signal.aborted) { interrumpido(); return; }
      try {
        drenado = canal.publish(EXCHANGE, clave, cuerpo, { ...propiedades, mandatory: true, persistent: true }, (error: unknown) => {
          if (error) terminar('NACK'); else { confirmado = true; comprobar(); }
        });
        publicado = true; comprobar();
      } catch { interrumpido(); }
    });
  }

  invalidar(sesion: SesionConsumo): void {
    sesion.controlador.abort();
    void sesion.conexion.close().catch(() => undefined);
    if (this.sesion === sesion) this.sesion = undefined;
  }
  cerrar(): void {
    this.cerrado = true; this.apertura?.abort();
    if (this.sesion) this.invalidar(this.sesion);
  }

  async cerrarOrdenado(): Promise<void> {
    this.cerrado = true; this.apertura?.abort();
    const sesion = this.sesion;
    if (!sesion || sesion.controlador.signal.aborted) { this.cerrar(); return; }
    sesion.cerrando = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const finalizar = async () => {
      // close-ok del canal confirma que el broker procesó los ack anteriores.
      await sesion.principal.close();
      await sesion.reintentos.close();
      await sesion.publicacion.close();
      await sesion.conexion.close();
    };
    try {
      await Promise.race([finalizar(), new Promise<void>(resolve => { temporizador = setTimeout(() => { sesion.controlador.abort(); resolve(); }, 5000); })]);
    } catch { /* Resultado de cierre incierto: puede haber reentrega, nunca descartar. */ }
    finally { clearTimeout(temporizador); this.invalidar(sesion); }
  }
}
