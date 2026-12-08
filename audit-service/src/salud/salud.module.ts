import { Module } from '@nestjs/common';
import { SaludController } from './controllers/salud.controller.js';

@Module({ controllers: [SaludController] })
export class SaludModule {}
