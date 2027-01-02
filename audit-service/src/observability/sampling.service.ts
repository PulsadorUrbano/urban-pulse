import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ObservabilityService } from './observability.service.js';
import type { Source } from './observability.service.js';

/** Un muestreo en vuelo, independiente de los scrapes y de la operación de negocio. */
export abstract class SamplingService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private timer?: ReturnType<typeof setTimeout>;
  private job?: Promise<void>;
  protected stopped = false;
  constructor(
    protected readonly observability: ObservabilityService,
    private readonly source: Source,
  ) {}
  protected abstract collect(): Promise<void>;
  protected abstract close(): Promise<void>;
  onApplicationBootstrap(): void {
    if (
      !this.observability.config.enabled ||
      this.stopped ||
      this.job ||
      this.timer
    )
      return;
    this.observability.initializeSource(this.source);
    this.cycle();
  }
  private cycle(): void {
    this.job = this.collect()
      .catch(() => {
        if (!this.stopped) this.observability.failSource(this.source);
      })
      .finally(() => {
        this.job = undefined;
        if (!this.stopped) {
          this.timer = setTimeout(() => {
            this.timer = undefined;
            this.cycle();
          }, 10000);
          this.timer.unref();
        }
      });
  }
  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.close();
    await this.job;
  }
}
