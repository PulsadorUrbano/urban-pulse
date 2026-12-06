import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ALL_SOURCE_KEYS, type SourceKey } from '../contracts/index.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { IngestionOrchestratorService } from './ingestion-orchestrator.service.js';

/**
 * Limite maximo de milisegundos admitido por setInterval en Node.js (2^31 - 1).
 */
export const MAX_INTERVAL_MS = 2_147_483_647;

const VALID_SOURCE_KEYS: ReadonlySet<string> = new Set<string>(ALL_SOURCE_KEYS);

function isSourceKey(value: string): value is SourceKey {
  return VALID_SOURCE_KEYS.has(value);
}

function isFlagEnabled(
  rawValue: string | boolean | undefined,
  defaultValue: boolean,
): boolean {
  if (rawValue === undefined || rawValue === null) {
    return defaultValue;
  }
  if (typeof rawValue === 'boolean') {
    return rawValue;
  }
  const normalized = rawValue.trim().toLowerCase();
  if (normalized === '') {
    return defaultValue;
  }
  return normalized !== 'false' && normalized !== '0';
}

/**
 * Planificador interno de ingesta periodica por fuente con catch-up inicial opcional.
 */
@Injectable()
export class IngestionSchedulerService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(IngestionSchedulerService.name);
  private readonly timers = new Map<SourceKey, NodeJS.Timeout>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly orchestrator: IngestionOrchestratorService,
    private readonly configService: ConfigService,
  ) {}

  getScheduledSourceKeys(): readonly SourceKey[] {
    return Array.from(this.timers.keys());
  }

  async onModuleInit(): Promise<void> {
    const schedulerEnabled = isFlagEnabled(
      this.configService.get<string>('INGESTION_SCHEDULER_ENABLED'),
      true,
    );

    if (!schedulerEnabled) {
      this.logger.log(
        'Planificador de ingesta desactivado (INGESTION_SCHEDULER_ENABLED=false).',
      );
      return;
    }

    try {
      const periodicSources = await this.prisma.dataSource.findMany({
        where: {
          enabled: true,
          refreshIntervalSeconds: { not: null },
        },
        orderBy: { sourceKey: 'asc' },
      });

      for (const source of periodicSources) {
        if (
          source.refreshIntervalSeconds === null ||
          source.refreshIntervalSeconds <= 0
        ) {
          continue;
        }

        if (!isSourceKey(source.sourceKey)) {
          this.logger.warn(
            `Fuente desconocida en data_source: ${source.sourceKey}. No se programa intervalo.`,
          );
          continue;
        }

        const sourceKey = source.sourceKey;
        const rawIntervalMs = source.refreshIntervalSeconds * 1000;
        const intervalMs = Math.min(rawIntervalMs, MAX_INTERVAL_MS);

        if (rawIntervalMs > MAX_INTERVAL_MS) {
          this.logger.warn(
            `Intervalo de ${sourceKey} (${rawIntervalMs} ms) limitado al maximo de 32 bits (${MAX_INTERVAL_MS} ms).`,
          );
        }

        const timer = setInterval(() => {
          void this.orchestrator
            .runSource(sourceKey, 'schedule')
            .catch((error: unknown) => {
              const detail =
                error instanceof Error ? error.message : String(error);
              this.logger.error(
                `Error inesperado en la ejecucion programada de ${sourceKey}: ${detail}`,
              );
            });
        }, intervalMs);

        timer.unref();
        this.timers.set(sourceKey, timer);
        this.logger.log(
          `Intervalo de ingesta programado para ${sourceKey} cada ${intervalMs} ms.`,
        );
      }
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `No se pudieron cargar las fuentes periodicas al iniciar el planificador: ${detail}`,
      );
      return;
    }

    const startupCatchupEnabled = isFlagEnabled(
      this.configService.get<string>('INGESTION_STARTUP_CATCHUP'),
      true,
    );

    if (startupCatchupEnabled) {
      this.logger.log('Iniciando catch-up de fuentes vencidas tras arranque.');
      void this.orchestrator.runOverdueSources().catch((error: unknown) => {
        const detail = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Error inesperado durante el catch-up inicial de ingesta: ${detail}`,
        );
      });
    } else {
      this.logger.log(
        'Catch-up inicial desactivado (INGESTION_STARTUP_CATCHUP=false).',
      );
    }
  }

  onModuleDestroy(): void {
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    const clearedCount = this.timers.size;
    this.timers.clear();

    if (clearedCount > 0) {
      this.logger.log(
        `Planificador de ingesta detenido. Se limpiaron ${clearedCount} intervalos activos.`,
      );
    }
  }
}
