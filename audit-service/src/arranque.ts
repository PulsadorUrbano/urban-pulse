import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { validarEntorno } from './configuracion/entorno.js';
import { configurarConsultas } from './consultas/configuracion.js';
import { configurarMetricas } from './observabilidad/configuracion.js';

export async function arrancar(
  entorno: Readonly<Record<string, string | undefined>>,
): Promise<void> {
  const configuracion = validarEntorno(entorno);
  let consultas;
  try {
    consultas = configurarConsultas(entorno);
  } catch {
    throw new Error('Configuración de consultas de auditoría no válida.');
  }
  const aplicacion = await NestFactory.create(
    AppModule.configurar(
      configuracion.databaseUrl,
      configuracion.consumo,
      consultas,
      configurarMetricas(entorno),
      entorno.AUDIT_RABBITMQ_URL ?? '',
    ),
    { abortOnError: false },
  );
  aplicacion.enableShutdownHooks();
  try {
    await aplicacion.listen(configuracion.puerto, '0.0.0.0');
  } catch (error) {
    await aplicacion.close();
    throw error;
  }
}
