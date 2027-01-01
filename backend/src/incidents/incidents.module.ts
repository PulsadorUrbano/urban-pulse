import { S3Client } from '@aws-sdk/client-s3';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditoriaModule } from '../auditoria/auditoria.module.js';
import { AutenticacionJwtModule } from '../auth/autenticacion-jwt.module.js';
import { CategoriesController } from './categories.controller.js';
import { CategoriesService } from './categories.service.js';
import { AgrupacionController } from './controllers/agrupacion.controller.js';
import { CandidatosDuplicadosController } from './controllers/candidatos-duplicados.controller.js';
import { MapaIncidenciasController } from './controllers/mapa-incidencias.controller.js';
import { AccesoIncidenciasGuard } from './guards/acceso-incidencias.guard.js';
import { IncidentsController } from './incidents.controller.js';
import { IncidentsService } from './incidents.service.js';
import {
  AlmacenamientoFotosS3Service,
  S3_CLIENT,
} from './services/almacenamiento-fotos-s3.service.js';
import { AgrupacionService } from './services/agrupacion.service.js';
import { CandidatosDuplicadosService } from './services/candidatos-duplicados.service.js';
import { ContextoUrbanoService } from './services/contexto-urbano.service.js';
import { FotosIncidenciaService } from './services/fotos-incidencia.service.js';
import { GeocodificacionInversaService } from './services/geocodificacion-inversa.service.js';
import { MapaIncidenciasService } from './services/mapa-incidencias.service.js';

@Module({
  imports: [AutenticacionJwtModule, AuditoriaModule],
  controllers: [
    AgrupacionController,
    CandidatosDuplicadosController,
    MapaIncidenciasController,
    IncidentsController,
    CategoriesController,
  ],
  providers: [
    AgrupacionService,
    CandidatosDuplicadosService,
    MapaIncidenciasService,
    CategoriesService,
    IncidentsService,
    GeocodificacionInversaService,
    AccesoIncidenciasGuard,
    ContextoUrbanoService,
    FotosIncidenciaService,
    AlmacenamientoFotosS3Service,
    {
      provide: S3_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        new S3Client({
          region: config.get<string>('S3_REGION') || 'us-east-1',
        }),
    },
  ],
})
export class IncidentsModule {}
