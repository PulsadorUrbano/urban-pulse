import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule,
} from "@nestjs/common";
import type { ConfiguracionMetricas } from "./configuracion.js";
import { ConsultasMiddleware } from "./consultas.middleware.js";
import { MetricasController } from "./metricas.controller.js";
import { ObservabilidadService } from "./observabilidad.service.js";
import { ColasMetricasService } from "./colas-metricas.service.js";

@Global()
@Module({})
export class ObservabilidadModule implements NestModule {
  constructor(
    @Inject(ObservabilidadService)
    private readonly observabilidad: ObservabilidadService,
  ) {}
  static configurar(
    configuracion: ConfiguracionMetricas,
    url: string,
  ): DynamicModule {
    return {
      module: ObservabilidadModule,
      controllers: configuracion.habilitado ? [MetricasController] : [],
      providers: [
        {
          provide: ObservabilidadService,
          useFactory: () => new ObservabilidadService(configuracion),
        },
        {
          provide: ColasMetricasService,
          inject: [ObservabilidadService],
          useFactory: (observabilidad: ObservabilidadService) =>
            new ColasMetricasService(observabilidad, url),
        },
      ],
      exports: [ObservabilidadService],
    };
  }
  configure(consumer: MiddlewareConsumer): void {
    const middleware = new ConsultasMiddleware(this.observabilidad);
    consumer.apply(middleware.use.bind(middleware)).forRoutes("{*path}");
  }
}
