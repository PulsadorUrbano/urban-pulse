import type { Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ObserveInstrument } from '../aplicacion-incidencias.module.js';
import { anunciarArranqueCoordinado } from './arranque-coordinado.js';
import { registrarPeticion } from './registro-conexion-web.js';
import { configurarSwaggerDesarrollo } from './swagger-desarrollo.js';

function obtenerPuertoSolicitado(): number {
  const valor = process.env.PORT;
  const puerto = valor === undefined ? 3000 : Number(valor);

  if (
    (valor !== undefined && valor.trim() === '') ||
    !Number.isInteger(puerto) ||
    puerto < 0 ||
    puerto > 65535
  ) {
    throw new Error('PORT debe ser un entero entre 0 y 65535.');
  }

  return puerto;
}

export async function arrancarApi(modulo: Type<unknown>, titulo: string) {
  const app = await NestFactory.create(modulo, {
    instrument: ObserveInstrument,
    cors: { origin: ['http://localhost:8081', 'http://127.0.0.1:8081'] },
  });
  app.use(registrarPeticion);
  app.enableShutdownHooks();

  const config = new DocumentBuilder()
    .setTitle(titulo)
    .setDescription('Documentación de la API de Urban Pulse')
    .setVersion('development')
    .addBearerAuth()
    .build();

  const documentFactory = () => {
    const documento = SwaggerModule.createDocument(app, config);
    configurarSwaggerDesarrollo(documento);
    return documento;
  };
  SwaggerModule.setup('', app, documentFactory);

  await app.listen(obtenerPuertoSolicitado(), '0.0.0.0');
  const servidor = app.getHttpServer();
  const direccion = servidor.address();
  const puertoReal = typeof direccion === 'object' && direccion !== null ? direccion.port : undefined;

  if (puertoReal === undefined) {
    throw new Error('No se pudo determinar el puerto real del backend.');
  }

  anunciarArranqueCoordinado(puertoReal);
}
