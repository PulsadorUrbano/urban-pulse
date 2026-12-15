import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { IngestionOrchestratorService } from '../ingestion/ingestion-orchestrator.service.js';
import {
  executeIngestCliCommand,
  formatIngestCliResult,
  parseIngestCliArgs,
} from './ingest-cli.js';

export async function runIngestCli(
  argv: readonly string[] = process.argv.slice(2),
): Promise<number> {
  let appContext: INestApplicationContext | undefined;

  try {
    const command = parseIngestCliArgs(argv);

    if (command.mode === 'list') {
      const result = await executeIngestCliCommand(command);
      console.log(formatIngestCliResult(result));
      process.exitCode = result.exitCode;
      return result.exitCode;
    }

    process.env['INGESTION_SCHEDULER_ENABLED'] = 'false';
    process.env['INGESTION_STARTUP_CATCHUP'] = 'false';

    appContext = await NestFactory.createApplicationContext(AppModule, {
      logger: ['error', 'warn', 'log'],
    });

    const orchestrator = appContext.get(IngestionOrchestratorService);
    const result = await executeIngestCliCommand(command, orchestrator);

    console.log(formatIngestCliResult(result));
    process.exitCode = result.exitCode;
    return result.exitCode;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error en la CLI de ingesta: ${message}`);
    process.exitCode = 1;
    return 1;
  } finally {
    if (appContext) {
      await appContext.close();
    }
  }
}

function isDirectExecution(): boolean {
  const entryArg = process.argv[1];
  if (!entryArg) {
    return false;
  }

  try {
    return (
      realpathSync(resolve(entryArg)) ===
      realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return resolve(entryArg) === fileURLToPath(import.meta.url);
  }
}

if (isDirectExecution()) {
  void runIngestCli();
}
