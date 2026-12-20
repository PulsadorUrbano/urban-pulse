import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

function resolvePort(): number {
  const raw = process.env['PORT'];
  const port = raw === undefined ? 3002 : Number(raw);
  if (
    (raw !== undefined && raw.trim() === '') ||
    !Number.isInteger(port) ||
    port < 0 ||
    port > 65535
  ) {
    throw new Error('PORT debe ser un entero entre 0 y 65535.');
  }
  return port;
}

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const openApiConfig = new DocumentBuilder()
    .setTitle('Urban Pulse Context Service API')
    .setDescription(
      'Microservicio de contexto urbano y meteorologico de Malaga (datos abiertos de Malaga y AEMET OpenData).',
    )
    .setVersion('1.0')
    .addTag(
      'Salud',
      'Comprobacion de estado del servicio y conectividad con context-db (PostGIS).',
    )
    .addTag(
      'Contexto',
      'Consulta geoespacial de contexto urbano, poblacion, trafico, meteorologia y frescura de fuentes.',
    )
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, openApiConfig);
  SwaggerModule.setup('docs', app, documentFactory);

  const port = resolvePort();
  await app.listen(port, '0.0.0.0');
  logger.log(`context-service escuchando en el puerto ${port}`);
}

await bootstrap();
