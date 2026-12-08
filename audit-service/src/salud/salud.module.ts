import { Module } from '@nestjs/common';
import { SaludController } from './controllers/salud.controller.js';
import { PreparacionController } from './controllers/preparacion.controller.js';

@Module({ controllers: [SaludController, PreparacionController] })
export class SaludModule {}
