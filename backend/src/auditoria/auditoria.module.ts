import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { OutboxAuditoriaService } from './services/outbox-auditoria.service.js';
import { ConexionRabbitmqService } from './services/conexion-rabbitmq.service.js';

@Module({
  imports: [ConfigModule],
  providers: [OutboxAuditoriaService, ConexionRabbitmqService],
  exports: [OutboxAuditoriaService],
})
export class AuditoriaModule {}
