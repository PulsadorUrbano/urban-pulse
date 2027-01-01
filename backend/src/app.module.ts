import { Module } from '@nestjs/common';
import { AplicacionIncidenciasModule } from './aplicacion-incidencias.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ConsultasAuditoriaModule } from './consultas-auditoria/consultas-auditoria.module.js';
import { DispositivosModule } from './dispositivos/dispositivos.module.js';
import { NotificacionesModule } from './notificaciones/notificaciones.module.js';

export {
  ObserveModule,
  ObserveInstrument,
} from './aplicacion-incidencias.module.js';

@Module({
  imports: [
    AplicacionIncidenciasModule,
    AuthModule,
    ConsultasAuditoriaModule,
    DispositivosModule,
    NotificacionesModule,
  ],
})
export class AppModule {}
