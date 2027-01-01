import { Logger } from '@nestjs/common';
import { Counter, Gauge, Histogram, Registry } from 'prom-client';
import type { ConfiguracionMetricas } from './configuracion.js';

export type ResultadoPublicacion = 'confirmado' | 'fallo' | 'marcado_incierto';
export type ResultadoConsumo = 'insertado' | 'duplicado' | 'retry' | 'failed';
export type Fuente = 'sql' | 'amqp';
export const COLAS = ['events', 'retry', 'failed'] as const;
export type Cola = (typeof COLAS)[number];
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Registro privado de una aplicación; ninguna operación de telemetría propaga errores. */
export class ObservabilidadService {
  readonly registro = new Registry();
  private readonly logger = new Logger('Auditoria');
  private readonly publicaciones;
  private readonly consumos;
  private readonly consultas;
  private readonly duraciones;
  private readonly pendientes;
  private readonly antiguedad;
  private readonly colas;
  private readonly recogida;
  private readonly fechaRecogida;

  constructor(readonly configuracion: ConfiguracionMetricas) {
    const registros = { registers: [this.registro] };
    this.publicaciones = new Counter({
      ...registros,
      name: 'urbanpulse_audit_publish_total',
      help: 'Intentos de publicación finalizados; no eventos únicos.',
      labelNames: ['resultado'] as const,
    });
    this.consumos = new Counter({
      ...registros,
      name: 'urbanpulse_audit_consume_total',
      help: 'Resultados de procesamiento o traslado confirmado; no eventos únicos.',
      labelNames: ['resultado'] as const,
    });
    this.consultas = new Counter({
      ...registros,
      name: 'urbanpulse_audit_query_total',
      help: 'Consultas HTTP terminadas por ruta y estado.',
      labelNames: ['ruta', 'estado'] as const,
    });
    this.duraciones = new Histogram({
      ...registros,
      name: 'urbanpulse_audit_query_duration_seconds',
      help: 'Duración de consultas HTTP hasta terminar la respuesta.',
      labelNames: ['ruta', 'estado'] as const,
      buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
    });
    // La etiqueta fuente permite retirar las muestras sin publicar un cero ficticio.
    this.pendientes = new Gauge({
      ...registros,
      name: 'urbanpulse_audit_outbox_pending',
      help: 'Filas pendientes de publicación, incluidas reservas.',
      labelNames: ['fuente'] as const,
    });
    this.antiguedad = new Gauge({
      ...registros,
      name: 'urbanpulse_audit_outbox_oldest_pending_seconds',
      help: 'Antigüedad del pendiente más antiguo con reloj SQL.',
      labelNames: ['fuente'] as const,
    });
    this.colas = new Gauge({
      ...registros,
      name: 'urbanpulse_audit_queue_ready',
      help: 'Mensajes listos; excluye entregas sin ack.',
      labelNames: ['cola'] as const,
    });
    this.recogida = new Gauge({
      ...registros,
      name: 'urbanpulse_audit_collection_success',
      help: 'Éxito del último muestreo: 1 o 0.',
      labelNames: ['fuente'] as const,
    });
    this.fechaRecogida = new Gauge({
      ...registros,
      name: 'urbanpulse_audit_collection_timestamp_seconds',
      help: 'Fecha Unix del último muestreo correcto, 0 si nunca lo hubo.',
      labelNames: ['fuente'] as const,
    });
  }

  private seguro(accion: () => void): void {
    try {
      accion();
    } catch {
      /* La telemetría no altera la operación observada. */
    }
  }

  private log(etapa: string, resultado: string, identidad?: unknown): void {
    const ids: Record<string, string> = {};
    if (identidad !== null && typeof identidad === 'object') {
      for (const campo of ['eventId', 'correlationId'] as const) {
        const valor =
          campo in identidad
            ? (identidad as Record<string, unknown>)[campo]
            : undefined;
        if (typeof valor === 'string' && UUID.test(valor)) ids[campo] = valor;
      }
    }
    this.seguro(() =>
      this.logger.log(JSON.stringify({ etapa, resultado, ...ids })),
    );
  }

  publicacion(resultado: ResultadoPublicacion, evento: unknown): void {
    this.seguro(() => {
      if (!['confirmado', 'fallo', 'marcado_incierto'].includes(resultado))
        return;
      this.log('publicacion', resultado, evento);
      if (this.configuracion.habilitado) this.publicaciones.inc({ resultado });
    });
  }

  consumo(resultado: ResultadoConsumo, evento?: unknown): void {
    this.seguro(() => {
      if (!['insertado', 'duplicado', 'retry', 'failed'].includes(resultado))
        return;
      this.log('consumo', resultado, evento);
      if (this.configuracion.habilitado) this.consumos.inc({ resultado });
    });
  }

  consulta(
    ruta: 'listado' | 'detalle' | 'estadisticas',
    estado: string,
    segundos: number,
    correlationId: string,
  ): void {
    this.seguro(() => {
      if (
        !['listado', 'detalle', 'estadisticas'].includes(ruta) ||
        !/^[1-5]\d\d$|^abortada$/.test(estado) ||
        !Number.isFinite(segundos) ||
        segundos < 0
      )
        return;
      this.seguro(() =>
        this.logger.log(
          JSON.stringify({
            etapa: 'consulta',
            ruta,
            estado,
            duracionMs: Math.round(segundos * 1000),
            ...(UUID.test(correlationId) ? { correlationId } : {}),
          }),
        ),
      );
      if (this.configuracion.habilitado) {
        this.consultas.inc({ ruta, estado });
        this.duraciones.observe({ ruta, estado }, segundos);
      }
    });
  }

  iniciarFuente(fuente: Fuente): void {
    this.recogida.set({ fuente }, 0);
    this.fechaRecogida.set({ fuente }, 0);
  }
  falloFuente(fuente: Fuente): void {
    this.recogida.set({ fuente }, 0);
    if (fuente === 'sql') {
      this.pendientes.remove('sql');
      this.antiguedad.remove('sql');
    } else for (const cola of COLAS) this.colas.remove(cola);
  }
  muestraSql(pendientes: number, antiguedad: number): void {
    if (
      !Number.isSafeInteger(pendientes) ||
      pendientes < 0 ||
      !Number.isFinite(antiguedad) ||
      antiguedad < 0
    )
      throw new Error('MUESTRA_INVALIDA');
    this.pendientes.set({ fuente: 'sql' }, pendientes);
    this.antiguedad.set({ fuente: 'sql' }, antiguedad);
    this.exito('sql');
  }
  muestraColas(valores: Readonly<Record<Cola, number>>): void {
    if (
      COLAS.some(
        (cola) => !Number.isSafeInteger(valores[cola]) || valores[cola] < 0,
      )
    )
      throw new Error('MUESTRA_INVALIDA');
    for (const cola of COLAS) this.colas.set({ cola }, valores[cola]);
    this.exito('amqp');
  }
  private exito(fuente: Fuente): void {
    this.recogida.set({ fuente }, 1);
    this.fechaRecogida.set({ fuente }, Date.now() / 1000);
  }
}
