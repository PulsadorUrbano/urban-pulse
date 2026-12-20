import type { ConfigService } from '@nestjs/config';
import { AEMET_DEFAULTS } from '../../contracts/index.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Lee el numero de dias de retencion del historico meteorologico desde configuracion,
 * aplicando el valor por defecto si no esta definido o es invalido.
 */
export function resolveWeatherRetentionDays(
  configService: ConfigService,
): number {
  const raw = configService.get<string | number>('WEATHER_RETENTION_DAYS');
  if (raw === undefined || raw === null || raw === '') {
    return AEMET_DEFAULTS.RETENTION_DAYS;
  }

  const parsed = typeof raw === 'number' ? raw : Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return AEMET_DEFAULTS.RETENTION_DAYS;
  }

  return Math.floor(parsed);
}

/**
 * Calcula el instante limite de retencion a partir de la fecha de referencia y los dias configurados.
 */
export function computeRetentionCutoff(now: Date, retentionDays: number): Date {
  return new Date(now.getTime() - retentionDays * MS_PER_DAY);
}
