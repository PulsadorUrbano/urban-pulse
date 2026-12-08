import { Module } from '@nestjs/common';
import { OutboxAuditoriaService } from './services/outbox-auditoria.service.js';

@Module({
  providers: [OutboxAuditoriaService],
  exports: [OutboxAuditoriaService],
})
export class AuditoriaModule {}
