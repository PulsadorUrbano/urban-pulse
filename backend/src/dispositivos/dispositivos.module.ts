import { Module } from '@nestjs/common';
import { DispositivosController } from './controllers/dispositivos.controller.js';
import { DispositivosService } from './services/dispositivos.service.js';

@Module({
  controllers: [DispositivosController],
  providers: [DispositivosService],
  exports: [DispositivosService],
})
export class DispositivosModule {}
