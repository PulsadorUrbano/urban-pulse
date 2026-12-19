import { connect, type ChannelModel } from "amqplib";
import { MuestreoService } from "./muestreo.service.js";
import { ObservabilidadService, type Cola } from "./observabilidad.service.js";

export class ColasMetricasService extends MuestreoService {
  private controlador?: AbortController;
  constructor(
    observabilidad: ObservabilidadService,
    private readonly url: string,
  ) {
    super(observabilidad, "amqp");
  }
  protected async recoger(): Promise<void> {
    if (!this.url) throw new Error("AMQP_NO_CONFIGURADO");
    const controlador = new AbortController();
    this.controlador = controlador;
    let conexion: ChannelModel | undefined;
    const cancelado = new Promise<never>((_, rechazar) =>
      controlador.signal.addEventListener(
        "abort",
        () => rechazar(new Error("MUESTREO_INTERRUMPIDO")),
        { once: true },
      ),
    );
    const temporizador = setTimeout(() => controlador.abort(), 2000);
    const leer = async () => {
      conexion = await connect(this.url, {
        timeout: 2000,
        signal: controlador.signal,
      });
      conexion.on("error", () => controlador.abort());
      if (controlador.signal.aborted) {
        void conexion.close().catch(() => undefined);
        throw new Error("CERRADO");
      }
      const canal = await conexion.createChannel();
      canal.on("error", () => controlador.abort());
      const valores = {} as Record<Cola, number>;
      for (const cola of ["events", "retry", "failed"] as const) {
        const estado = await canal.checkQueue("urbanpulse.audit." + cola);
        valores[cola] = estado.messageCount;
      }
      await canal.close();
      await conexion.close();
      return valores;
    };
    try {
      const valores = await Promise.race([leer(), cancelado]);
      if (!this.detenido) this.observabilidad.muestraColas(valores);
    } finally {
      clearTimeout(temporizador);
      controlador.abort();
      if (conexion) void conexion.close().catch(() => undefined);
      if (this.controlador === controlador) this.controlador = undefined;
    }
  }
  protected async cerrar(): Promise<void> {
    this.controlador?.abort();
  }
}
