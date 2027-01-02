// Proceso exclusivo del verificador, fuera de src/ y de la imagen productiva.
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { EventStoreService } from '../dist/consumer/services/event-store.service.js';

if (!process.send || !process.env.AUDIT_VERIFICACION_AISLADA)
  throw new Error('Solo se ejecuta desde verificar-consumidor.mjs');

if (process.argv[2] === 'commit-sin-ack') {
  const original = EventStoreService.prototype.process;
  EventStoreService.prototype.process = async function (event) {
    const result = await original.call(this, event);
    process.send({ tipo: 'commit', eventId: event.eventId });
    await new Promise(() => {});
    return result;
  };
}
const context = await NestFactory.createApplicationContext(
  AppModule.configure(process.env.AUDIT_DATABASE_URL, {
    enabled: true,
    url: process.env.AUDIT_RABBITMQ_URL,
  }),
  { logger: false, abortOnError: false },
);
process.send({ tipo: 'listo' });
process.on('message', async (message) => {
  if (message === 'cerrar') {
    await context.close();
    process.disconnect();
  }
});
