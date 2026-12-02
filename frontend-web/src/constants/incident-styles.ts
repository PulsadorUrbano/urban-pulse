import type { IncidentPriority, IncidentStatus } from '../types/incident';

export type AlertTone = 'emerald' | 'amber' | 'red';

export const PANEL_CLASS =
  'up-surface-l1 rounded-lg border border-zinc-200/90 bg-white dark:border-zinc-800 dark:bg-zinc-900';

export const FLOATING_PANEL_CLASS =
  'up-surface-l2 rounded-lg border border-zinc-200/90 bg-white/95 backdrop-blur-md dark:border-zinc-700/80 dark:bg-zinc-900/95';

export const CONTROL_BASE_CLASS =
  'h-8 rounded-md border border-zinc-300/80 bg-white text-xs font-medium text-zinc-900 transition-colors focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 disabled:cursor-not-allowed disabled:opacity-55 dark:border-zinc-700/80 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-100/15';

export const BTN_PRIMARY_CLASS =
  'up-pressable inline-flex items-center justify-center gap-1.5 rounded-md bg-zinc-900 font-semibold text-white hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white dark:focus-visible:outline-zinc-100';

export const BTN_SECONDARY_CLASS =
  'up-pressable inline-flex items-center justify-center gap-1.5 rounded-md border border-zinc-300/80 bg-white font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-zinc-100';

export const BADGE_BASE_CLASS =
  'inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap';

export const NEUTRAL_BADGE_CLASS =
  `${BADGE_BASE_CLASS} border-zinc-200/90 bg-zinc-50/90 text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-300`;

const ACCENT_CHIP_BASE =
  'border-zinc-200/90 border-l-2 bg-zinc-50/90 text-zinc-800 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-200';

// Etiquetas institucionales sobrias: superficie neutra con acento lateral discreto (sin rellenos pastel).
export const STATUS_BADGE_CLASSES: Record<IncidentStatus, string> = {
  reported: `${ACCENT_CHIP_BASE} border-l-amber-600 dark:border-l-amber-500`,
  validated: `${ACCENT_CHIP_BASE} border-l-sky-700 dark:border-l-sky-400`,
  assigned: `${ACCENT_CHIP_BASE} border-l-blue-700 dark:border-l-blue-400`,
  in_progress: `${ACCENT_CHIP_BASE} border-l-amber-700 dark:border-l-amber-400`,
  resolved: `${ACCENT_CHIP_BASE} border-l-emerald-700 dark:border-l-emerald-500`,
  reopened: `${ACCENT_CHIP_BASE} border-l-red-700 dark:border-l-red-500`,
  rejected: `${ACCENT_CHIP_BASE} border-l-zinc-500 text-zinc-600 dark:border-l-zinc-400 dark:text-zinc-400`,
  closed: `${ACCENT_CHIP_BASE} border-l-zinc-400 text-zinc-600 dark:border-l-zinc-600 dark:text-zinc-400`,
};

// Indicadores puntuales clásicos (usados a la izquierda del listado y junto a etiquetas neutras).
export const STATUS_DOT_CLASSES: Record<IncidentStatus, string> = {
  reported: 'bg-amber-600 dark:bg-amber-500',
  validated: 'bg-sky-700 dark:bg-sky-400',
  assigned: 'bg-blue-700 dark:bg-blue-400',
  in_progress: 'bg-amber-700 dark:bg-amber-400',
  resolved: 'bg-emerald-700 dark:bg-emerald-500',
  reopened: 'bg-red-700 dark:bg-red-500',
  rejected: 'bg-zinc-500 dark:bg-zinc-400',
  closed: 'bg-zinc-400 dark:bg-zinc-600',
};

// Semáforo institucional de prioridad: carmesí para alta, ocre para media, neutro para baja.
export const PRIORITY_BADGE_CLASSES: Record<IncidentPriority, string> = {
  high: `${ACCENT_CHIP_BASE} border-l-red-700 dark:border-l-red-500`,
  medium: `${ACCENT_CHIP_BASE} border-l-amber-600 dark:border-l-amber-500`,
  low: `${ACCENT_CHIP_BASE} border-l-zinc-400 text-zinc-600 dark:border-l-zinc-500 dark:text-zinc-400`,
};

export const PRIORITY_DOT_CLASSES: Record<IncidentPriority, string> = {
  high: 'bg-red-700 dark:bg-red-500',
  medium: 'bg-amber-600 dark:bg-amber-500',
  low: 'bg-zinc-400 dark:bg-zinc-500',
};

export const MAP_PIN_CLASSES: Record<IncidentPriority | 'resolved' | 'closed', string> = {
  high: 'up-pin up-pin--high',
  medium: 'up-pin up-pin--medium',
  low: 'up-pin up-pin--low',
  resolved: 'up-pin up-pin--resolved',
  closed: 'up-pin up-pin--closed',
};

export function resolveMapPinClass(status: IncidentStatus, priority: IncidentPriority): string {
  if (status === 'resolved') return MAP_PIN_CLASSES.resolved;
  if (status === 'closed' || status === 'rejected') return MAP_PIN_CLASSES.closed;
  return MAP_PIN_CLASSES[priority];
}

const ALERT_BASE_CLASS =
  'flex items-start gap-2.5 rounded-md border border-zinc-200/90 border-l-[3px] bg-white px-3.5 py-2.5 text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200';

export const ALERT_CLASSES: Record<AlertTone, string> = {
  emerald: `${ALERT_BASE_CLASS} border-l-emerald-700 dark:border-l-emerald-500`,
  amber: `${ALERT_BASE_CLASS} border-l-amber-600 dark:border-l-amber-500`,
  red: `${ALERT_BASE_CLASS} border-l-red-700 dark:border-l-red-500`,
};
