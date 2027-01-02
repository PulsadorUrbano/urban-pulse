import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { validateEnvironment } from './config/environment.js';
import { configureQueries } from './queries/config.js';
import { configureMetrics } from './observability/config.js';

export async function bootstrap(
  environment: Readonly<Record<string, string | undefined>>,
): Promise<void> {
  const config = validateEnvironment(environment);
  let queries;
  try {
    queries = configureQueries(environment);
  } catch {
    throw new Error('Configuración de consultas de auditoría no válida.');
  }
  const application = await NestFactory.create(
    AppModule.configure(
      config.databaseUrl,
      config.consumer,
      queries,
      configureMetrics(environment),
      environment.AUDIT_RABBITMQ_URL ?? '',
    ),
    { abortOnError: false },
  );
  application.enableShutdownHooks();
  try {
    await application.listen(config.port, '0.0.0.0');
  } catch (error) {
    await application.close();
    throw error;
  }
}
