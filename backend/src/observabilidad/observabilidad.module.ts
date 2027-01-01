import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import {
  configurarMetricas,
  type ConfiguracionMetricas,
} from './configuracion.js';
import { ConsultasMiddleware } from './consultas.middleware.js';
import { MetricasController } from './metricas.controller.js';
import { ObservabilidadService } from './observabilidad.service.js';
import { OutboxMetricasService } from './outbox-metricas.service.js';

@Global()
@Module({})
export class ObservabilidadModule implements NestModule {
  constructor(
    @Inject(ObservabilidadService)
    private readonly observabilidad: ObservabilidadService,
  ) {}
  static configurar(
    configuracion: ConfiguracionMetricas = configurarMetricas(process.env),
  ): DynamicModule {
    return {
      module: ObservabilidadModule,
      imports: [ConfigModule],
      controllers: configuracion.habilitado ? [MetricasController] : [],
      providers: [
        {
          provide: ObservabilidadService,
          useFactory: () => new ObservabilidadService(configuracion),
        },
        {
          provide: OutboxMetricasService,
          inject: [ObservabilidadService, ConfigService],
          useFactory: (
            observabilidad: ObservabilidadService,
            config: ConfigService,
          ) =>
            new OutboxMetricasService(
              observabilidad,
              config.get<string>('DATABASE_URL') ?? '',
            ),
        },
      ],
      exports: [ObservabilidadService],
    };
  }
  configure(consumer: MiddlewareConsumer): void {
    const middleware = new ConsultasMiddleware(this.observabilidad);
    consumer.apply(middleware.use.bind(middleware)).forRoutes('{*path}');
  }
}
