import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { validarEntorno } from './configuracion/entorno.js';

export async function arrancar(
  entorno: Readonly<Record<string, string | undefined>>,
): Promise<void> {
  const { puerto, databaseUrl } = validarEntorno(entorno);
  const aplicacion = await NestFactory.create(
    AppModule.configurar(databaseUrl),
    { abortOnError: false },
  );
  aplicacion.enableShutdownHooks();
  try {
    await aplicacion.listen(puerto, '0.0.0.0');
  } catch (error) {
    await aplicacion.close();
    throw error;
  }
}
