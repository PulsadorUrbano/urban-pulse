import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { OutboxAuditoriaService } from './services/outbox-auditoria.service.js';
import { ConexionRabbitmqService } from './services/conexion-rabbitmq.service.js';
import { PublicadorOutboxService } from './services/publicador-outbox.service.js';
import { PrismaModule } from '../prisma/prisma.module.js';

@Module({
  imports: [ConfigModule, PrismaModule],
  providers: [
    OutboxAuditoriaService,
    ConexionRabbitmqService,
    PublicadorOutboxService,
  ],
  exports: [OutboxAuditoriaService],
})
export class AuditoriaModule {}
