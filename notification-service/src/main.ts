import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { arrancar } from './arranque.js';
import { ErrorConfiguracion } from './configuracion/entorno.js';

try {
  await arrancar(process.env);
} catch (error) {
  // Solo se muestran errores propios: los de librerías podrían incluir credenciales.
  Logger.error(
    error instanceof ErrorConfiguracion
      ? error.message
      : 'No se pudo iniciar el servicio de notificaciones.',
    'Arranque',
  );
  process.exitCode = 1;
}
