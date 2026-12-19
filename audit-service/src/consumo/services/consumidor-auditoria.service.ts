import { Logger } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import type { Channel, ConsumeMessage } from 'amqplib';
import { validarEvento } from '../validacion/validar-evento.js';
import { ErrorEventoInvalido } from '../validacion/error-evento.js';
import { COLA, COLA_REINTENTOS, ErrorMetadatos, ESPERAS, huella, leerMetadatos, propiedadesTraslado } from '../configuracion/metadatos.js';
import type { Metadatos } from '../configuracion/metadatos.js';
import { PersistirEventoService } from './persistir-evento.service.js';
import { esperar, TransporteConsumidorService } from './transporte-consumidor.service.js';
import type { SesionConsumo } from './transporte-consumidor.service.js';
import type { ObservabilidadService } from '../../observabilidad/observabilidad.service.js';

export class ConsumidorAuditoriaService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ConsumidorAuditoriaService.name);
  private readonly parada = new AbortController();
  private readonly trabajos = new Set<Promise<void>>();
  private ciclo?: Promise<void>;
  private sesion?: SesionConsumo;
  private etiquetas: { canal: Channel; etiqueta: string }[] = [];
  private fallosConexion = 0;

  constructor(private readonly persistencia: PersistirEventoService, private readonly transporte: TransporteConsumidorService, private readonly habilitado: boolean, private readonly observabilidad?: ObservabilidadService) {}

  onApplicationBootstrap(): void { if (this.habilitado && !this.ciclo) this.ciclo = this.ejecutar(); }

  private async ejecutar(): Promise<void> {
    while (!this.parada.signal.aborted) {
      let sesion: SesionConsumo | undefined;
      try {
        sesion = await this.transporte.abrir(); this.sesion = sesion;
        if (this.parada.signal.aborted) break;
        this.etiquetas = [];
        for (const [canal, cola, esReintento] of [[sesion.principal, COLA, false], [sesion.reintentos, COLA_REINTENTOS, true]] as const) {
          const actual = sesion;
          const consumidor = await canal.consume(cola, mensaje => {
            if (!mensaje) { this.transporte.invalidar(actual); return; }
            if (this.parada.signal.aborted) return;
            const trabajo = this.procesarEntrega(actual, canal, mensaje, esReintento).catch(() => this.transporte.invalidar(actual));
            this.trabajos.add(trabajo); void trabajo.finally(() => this.trabajos.delete(trabajo));
          }, { noAck: false });
          this.etiquetas.push({ canal, etiqueta: consumidor.consumerTag });
        }
        await esperar(2147483647, sesion.controlador.signal);
      } catch { this.logger.warn('Consumidor de auditoría temporalmente no disponible.'); }
      finally { if (sesion) this.transporte.invalidar(sesion); this.sesion = undefined; this.etiquetas = []; }
      if (!this.parada.signal.aborted) await esperar(Math.min(60000, 1000 * 2 ** Math.min(this.fallosConexion++, 6)), this.parada.signal);
    }
  }

  async procesarEntrega(sesion: SesionConsumo, canal: Channel, mensaje: ConsumeMessage, esReintento: boolean): Promise<void> {
    let metadatos: Metadatos = { intento: 0, reenvios: 1, noAntes: 0 };
    let codigo: string | undefined;
    let transitorio = false;
    let eventoValidado: unknown;
    try {
      metadatos = leerMetadatos(mensaje, esReintento);
      if (metadatos.noAntes > Date.now()) await esperar(metadatos.noAntes - Date.now(), sesion.controlador.signal);
      if (sesion.controlador.signal.aborted || this.parada.signal.aborted) return;
      const evento = validarEvento(mensaje.content, mensaje.properties);
      eventoValidado = evento;
      const resultado = await this.persistencia.procesar(evento);
      if (resultado === 'INSERTADO' || resultado === 'DUPLICADO') {
        this.observabilidad?.consumo(resultado === 'INSERTADO' ? 'insertado' : 'duplicado', evento);
        if (!sesion.controlador.signal.aborted) { canal.ack(mensaje, false); this.fallosConexion = 0; }
        return;
      }
      codigo = resultado;
    } catch (error: unknown) {
      if (error instanceof ErrorEventoInvalido) codigo = error.codigo;
      else if (error instanceof ErrorMetadatos) codigo = 'METADATOS_INVALIDOS';
      else { codigo = 'TRANSITORIO'; transitorio = true; }
    }
    if (sesion.controlador.signal.aborted || this.parada.signal.aborted) return;
    const reintentar = transitorio && metadatos.intento < ESPERAS.length;
    if (reintentar) metadatos = { ...metadatos, noAntes: Date.now() + ESPERAS[metadatos.intento]!, intento: metadatos.intento + 1 };
    else if (transitorio) codigo = 'REINTENTOS_AGOTADOS';
    await this.transporte.publicar(sesion, reintentar ? 'incident.retry' : 'incident.failed', mensaje.content, propiedadesTraslado(mensaje, metadatos, codigo!));
    this.observabilidad?.consumo(reintentar ? 'retry' : 'failed', eventoValidado);
    if (!sesion.controlador.signal.aborted) { canal.ack(mensaje, false); this.fallosConexion = 0; }
    if (!reintentar) this.logger.warn(`Fallo de auditoría conservado: ${codigo}; failure-id=${huella(mensaje)}`);
  }

  async onModuleDestroy(): Promise<void> {
    this.parada.abort();
    const limite = new AbortController();
    const temporizador = setTimeout(() => limite.abort(), 5000);
    const drenar = async () => {
      await Promise.allSettled(this.etiquetas.map(({ canal, etiqueta }) => canal.cancel(etiqueta)));
      await Promise.allSettled(this.trabajos);
    };
    try { await Promise.race([drenar(), esperar(5000, limite.signal)]); }
    finally { clearTimeout(temporizador); limite.abort(); this.transporte.cerrar(); if (this.sesion) this.sesion.controlador.abort(); }
    if (this.ciclo) await this.ciclo;
  }
}
