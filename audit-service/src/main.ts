import 'dotenv/config';
import { Logger } from '@nestjs/common';
import { bootstrap } from './bootstrap.js';
import { ConfigurationError } from './config/environment.js';

try {
  await bootstrap(process.env);
} catch (error) {
  Logger.error(
    error instanceof ConfigurationError
      ? error.message
      : 'No se pudo iniciar el servicio de auditoría.',
    'Arranque',
  );
  process.exitCode = 1;
}
