import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Layers } from 'lucide-react';

import { STATUS_LABELS } from '../constants/incident-labels';
import { ALERT_CLASSES, BTN_SECONDARY_CLASS, NEUTRAL_BADGE_CLASS, PANEL_CLASS, STATUS_DOT_CLASSES } from '../constants/incident-styles';
import { useCursorPages } from '../hooks/use-cursor-pages';
import { useGroupMutation } from '../hooks/use-group-mutation';
import { fetchIncidentChildren, splitIncident } from '../services/incident-group.service';
import type { ChildIncident } from '../types/incident-group';
import { formatDateTime } from '../utils/format-date';
import { GroupDialog } from './group-dialog';
import { UrbanContextList } from './urban-context-list';

interface IncidentGroupNoticeProps {
  principalId: string;
  onOpenIncident?: (id: string) => void;
}

// Aviso en el detalle de una hija.
export function IncidentGroupNotice({ principalId, onOpenIncident }: IncidentGroupNoticeProps) {
  return (
    <div className={`${ALERT_CLASSES.amber} mb-3`}>
      <Layers className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
      <div>
        <p className="font-medium">Esta incidencia está agrupada y se gestiona desde su principal.</p>
        {onOpenIncident && (
          <button type="button" onClick={() => onOpenIncident(principalId)} className="mt-1 font-semibold underline">
            Abrir la principal
          </button>
        )}
      </div>
    </div>
  );
}

interface SplitDialogProps {
  principalId: string;
  child: ChildIncident;
  token: string;
  onSplit: () => void;
  onReload: () => void;
  onClose: () => void;
  onLogout: () => void;
}

function SplitDialog({ principalId, child, token, onSplit, onReload, onClose, onLogout }: SplitDialogProps) {
  const split = useGroupMutation(
    (reason) => splitIncident(principalId, child.id, { expectedChildVersion: child.version, reason }, token),
    onSplit,
    onLogout,
  );
  return (
    <GroupDialog
      title="Separar incidencia"
      reason={split.reason}
      onReasonChange={split.setReason}
      saving={split.saving}
      error={split.error}
      onReload={onReload}
      canSubmit={split.canSubmit}
      submitLabel="Separar incidencia"
      onSubmit={split.submit}
      onClose={onClose}
    >
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        «{child.title}» conservará su estado, su prioridad y su asignación actuales, y volverá a gestionarse por su cuenta.
      </p>
    </GroupDialog>
  );
}

interface IncidentGroupSectionProps {
  principalId: string;
  token: string;
  canSplit: boolean;
  disabled: boolean;
  onOpenIncident?: (id: string) => void;
  onSplit: (title: string) => void;
  onLogout: () => void;
}

function keyOfChild({ id }: ChildIncident): string {
  return id;
}

// Hijas de una incidencia principal, con su contexto guardado.
export function IncidentGroupSection({
  principalId, token, canSplit, disabled, onOpenIncident, onSplit, onLogout,
}: IncidentGroupSectionProps) {
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) => fetchIncidentChildren(principalId, token, cursor, signal),
    [principalId, token],
  );
  const children = useCursorPages(load, keyOfChild);
  const [selected, setSelected] = useState<ChildIncident | null>(null);
  useEffect(() => { if (children.accessStatus === 401) onLogout(); }, [children.accessStatus, onLogout]);

  return (
    <section className={`${PANEL_CLASS} mt-4 overflow-hidden`} aria-labelledby="group-heading">
      <div className="border-b border-zinc-200/80 bg-zinc-50/70 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-950/50">
        <h2 id="group-heading" className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Incidencias agrupadas
        </h2>
        <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
          Los cambios de estado, prioridad y asignación de esta incidencia se aplican también a ellas.
        </p>
      </div>
      <ul className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
        {children.items.map((child) => (
          <li key={child.id} className="px-5 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="break-words text-sm font-semibold text-zinc-900 dark:text-zinc-100">{child.title}</h3>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                  <span className={NEUTRAL_BADGE_CLASS}>
                    <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[child.status]}`} aria-hidden="true" />
                    {STATUS_LABELS[child.status]}
                  </span>
                  {formatDateTime(child.createdAt)}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {onOpenIncident && (
                  <button
                    type="button"
                    onClick={() => onOpenIncident(child.id)}
                    aria-label={`Abrir «${child.title}»`}
                    className={`${BTN_SECONDARY_CLASS} h-8 px-2.5 text-xs`}
                  >
                    Abrir
                  </button>
                )}
                {canSplit && (
                  <button
                    type="button"
                    onClick={() => setSelected(child)}
                    disabled={disabled}
                    aria-label={`Separar «${child.title}»`}
                    className={`${BTN_SECONDARY_CLASS} h-8 px-2.5 text-xs`}
                  >
                    Separar
                  </button>
                )}
              </div>
            </div>
            {child.urbanContext && (
              <details className="mt-2 text-xs">
                <summary className="w-fit cursor-pointer font-medium text-zinc-700 dark:text-zinc-300">Contexto al registrarla</summary>
                <UrbanContextList context={child.urbanContext} />
              </details>
            )}
          </li>
        ))}
      </ul>
      {children.loading && (
        <p role="status" className="px-5 py-3 text-xs text-zinc-500 dark:text-zinc-400">Cargando incidencias agrupadas…</p>
      )}
      {children.error && (
        <div role="alert" className={`${ALERT_CLASSES.red} m-3`}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
          <div>
            <p className="font-medium">{children.error}</p>
            <button type="button" onClick={children.retry} className="mt-1.5 font-semibold underline">Reintentar</button>
          </div>
        </div>
      )}
      {children.hasMore && !children.loading && !children.error && (
        <button type="button" onClick={children.loadMore} className={`${BTN_SECONDARY_CLASS} m-3 h-8 px-3 text-xs`}>
          Cargar más
        </button>
      )}
      {selected && (
        <SplitDialog
          principalId={principalId}
          child={selected}
          token={token}
          onSplit={() => { setSelected(null); onSplit(selected.title); }}
          onReload={() => { setSelected(null); children.reload(); }}
          onClose={() => setSelected(null)}
          onLogout={onLogout}
        />
      )}
    </section>
  );
}
