import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { arrancar } from './arranque.js';
import { ErrorConfiguracion } from './configuracion/entorno.js';

try {
  await arrancar(process.env);
} catch (error) {
  Logger.error(
    error instanceof ErrorConfiguracion
      ? error.message
      : 'No se pudo iniciar el servicio de auditoría.',
    'Arranque',
  );
  process.exitCode = 1;
}
