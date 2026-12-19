import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { AuthModule } from './auth/auth.module.js';
import { ConsultasAuditoriaModule } from './consultas-auditoria/consultas-auditoria.module.js';
import { ignorarTelemetriaAuditoria } from './consultas-auditoria/privacidad.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { DevSeedService } from './dev-seed/dev-seed.service.js';
import { HealthModule } from './health/health.module.js';
import { IncidentsModule } from './incidents/incidents.module.js';
import { validarModoDesarrollo } from './configuracion/modo-desarrollo.js';
import { ObservabilidadModule } from './observabilidad/observabilidad.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validarModoDesarrollo,
    }),
    ObservabilidadModule.configurar(),
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? '',
      appSecret: process.env.OBSERVE_APP_SECRET ?? '',
      serviceId: 'urban-pulse',
      http: { ignore: ignorarTelemetriaAuditoria },
    }),
    PrismaModule,
    AuthModule,
    ConsultasAuditoriaModule,
    HealthModule,
    IncidentsModule,
  ],
  providers: [DevSeedService],
})
export class AppModule {}
