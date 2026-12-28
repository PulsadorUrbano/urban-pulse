// Proceso exclusivo del verificador, fuera de src/ y de la imagen productiva.
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { PersistirEventoService } from '../dist/consumo/services/persistir-evento.service.js';

if (!process.send || !process.env.AUDIT_VERIFICACION_AISLADA) throw new Error('Solo se ejecuta desde verificar-consumidor.mjs');

if (process.argv[2] === 'commit-sin-ack') {
  const original = PersistirEventoService.prototype.procesar;
  PersistirEventoService.prototype.procesar = async function (evento) {
    const resultado = await original.call(this, evento);
    process.send({ tipo: 'commit', eventId: evento.eventId });
    await new Promise(() => {});
    return resultado;
  };
}
const contexto = await NestFactory.createApplicationContext(AppModule.configurar(process.env.AUDIT_DATABASE_URL, { habilitado: true, url: process.env.AUDIT_RABBITMQ_URL }), { logger: false, abortOnError: false });
process.send({ tipo: 'listo' });
process.on('message', async mensaje => {
  if (mensaje === 'cerrar') { await contexto.close(); process.disconnect(); }
});
