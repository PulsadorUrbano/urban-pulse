import { ArrowRight, X } from 'lucide-react';

import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/incident-labels';
import {
  BTN_PRIMARY_CLASS,
  FLOATING_PANEL_CLASS,
  NEUTRAL_BADGE_CLASS,
  PRIORITY_DOT_CLASSES,
  STATUS_DOT_CLASSES,
} from '../constants/incident-styles';
import type { IncidentDetail } from '../types/incident';

export type IncidentMapCardData = Pick<IncidentDetail, 'id' | 'title' | 'status' | 'priority' | 'category'>;

interface IncidentMapCardProps {
  incident: IncidentMapCardData;
  onClose: () => void;
  onOpenIncident?: (id: string) => void;
}

export function IncidentMapCard({ incident, onClose, onOpenIncident }: IncidentMapCardProps) {
  return (
    <section
      aria-label="Incidencia seleccionada"
      className={`${FLOATING_PANEL_CLASS} up-popover p-3.5`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold leading-snug tracking-tight text-zinc-900 dark:text-zinc-100">
            {incident.title}
          </h3>
          <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
            {incident.category || 'Sin categoría'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ficha de incidencia"
          className="up-pressable inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-zinc-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/70 pt-2.5 dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={NEUTRAL_BADGE_CLASS}>
            <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[incident.status]}`} aria-hidden="true" />
            {STATUS_LABELS[incident.status]}
          </span>
          <span className={NEUTRAL_BADGE_CLASS}>
            <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT_CLASSES[incident.priority]}`} aria-hidden="true" />
            {PRIORITY_LABELS[incident.priority]}
          </span>
        </div>
        {onOpenIncident && <button
          type="button"
          onClick={() => onOpenIncident(incident.id)}
          className={`${BTN_PRIMARY_CLASS} h-7 gap-1 px-2.5 text-xs`}
        >
          <span>Abrir expediente</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>}
      </div>
    </section>
  );
}
