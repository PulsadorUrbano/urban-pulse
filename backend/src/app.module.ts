import { Module } from '@nestjs/common';
import { AplicacionIncidenciasModule } from './aplicacion-incidencias.module.js';
import { AuthModule } from './auth/auth.module.js';

@Module({
  imports: [AplicacionIncidenciasModule, AuthModule],
})
export class AppModule {}
