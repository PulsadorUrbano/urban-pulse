import { X } from 'lucide-react';

import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/incident-labels';
import type { IncidentDetail } from '../types/incident';

export type IncidentMapCardData = Pick<IncidentDetail, 'id' | 'title' | 'status' | 'priority' | 'category'>;

interface IncidentMapCardProps {
  incident: IncidentMapCardData;
  onClose: () => void;
  onOpenIncident: (id: string) => void;
}

export function IncidentMapCard({ incident, onClose, onOpenIncident }: IncidentMapCardProps) {
  return (
    <section
      aria-label="Incidencia seleccionada"
      className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 break-words font-bold text-zinc-900 dark:text-zinc-100">{incident.title}</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar ficha de incidencia"
          className="shrink-0 rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <dl className="mt-3 grid gap-2 text-sm text-zinc-900 dark:text-zinc-100 sm:grid-cols-3">
        <div><dt className="text-zinc-600 dark:text-zinc-400">Estado</dt><dd>{STATUS_LABELS[incident.status]}</dd></div>
        <div><dt className="text-zinc-600 dark:text-zinc-400">Prioridad</dt><dd>{PRIORITY_LABELS[incident.priority]}</dd></div>
        <div><dt className="text-zinc-600 dark:text-zinc-400">Categoría</dt><dd>{incident.category || 'Sin categoría'}</dd></div>
      </dl>
      <button
        type="button"
        onClick={() => onOpenIncident(incident.id)}
        className="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
      >
        Ver detalle
      </button>
    </section>
  );
}
