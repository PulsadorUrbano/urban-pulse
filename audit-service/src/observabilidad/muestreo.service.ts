import type { OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { ObservabilidadService } from "./observabilidad.service.js";
import type { Fuente } from "./observabilidad.service.js";

/** Un muestreo en vuelo, independiente de los scrapes y de la operación de negocio. */
export abstract class MuestreoService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private temporizador?: ReturnType<typeof setTimeout>;
  private trabajo?: Promise<void>;
  protected detenido = false;
  constructor(
    protected readonly observabilidad: ObservabilidadService,
    private readonly fuente: Fuente,
  ) {}
  protected abstract recoger(): Promise<void>;
  protected abstract cerrar(): Promise<void>;
  onApplicationBootstrap(): void {
    if (
      !this.observabilidad.configuracion.habilitado ||
      this.detenido ||
      this.trabajo ||
      this.temporizador
    )
      return;
    this.observabilidad.iniciarFuente(this.fuente);
    this.ciclo();
  }
  private ciclo(): void {
    this.trabajo = this.recoger()
      .catch(() => {
        if (!this.detenido) this.observabilidad.falloFuente(this.fuente);
      })
      .finally(() => {
        this.trabajo = undefined;
        if (!this.detenido) {
          this.temporizador = setTimeout(() => {
            this.temporizador = undefined;
            this.ciclo();
          }, 10000);
          this.temporizador.unref();
        }
      });
  }
  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    clearTimeout(this.temporizador);
    await this.cerrar();
    await this.trabajo;
  }
}
