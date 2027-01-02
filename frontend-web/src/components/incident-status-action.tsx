import { useIncidentStatusAction } from '../hooks/use-incident-status-action';
import { ALERT_CLASSES, BTN_PRIMARY_CLASS, PANEL_CLASS } from '../constants/incident-styles';
import { STATUS_ACTION_LABELS } from '../utils/incident-status-actions';
import type { IncidentDetail } from '../types/incident';
import type { SessionUser } from '../types/user';

interface IncidentStatusActionProps {
  user: SessionUser;
  incident: IncidentDetail;
  token: string;
  onSaved: (incident: IncidentDetail) => void;
  onLogout: () => void;
  onReload: () => void;
}

export function IncidentStatusAction({ onReload, ...options }: IncidentStatusActionProps) {
  const action = useIncidentStatusAction(options);
  if (action.actions.length === 0) return null;
  return (
    <section className={`${PANEL_CLASS} p-4 sm:p-5`} aria-labelledby="status-action-heading">
      <h2 id="status-action-heading" className="text-base font-semibold">Gestión del estado</h2>
      {action.saved && <p role="status" className={`${ALERT_CLASSES.emerald} mt-3`}>Estado actualizado correctamente.</p>}
      {action.error && (
        <div role="alert" className={`${ALERT_CLASSES.red} mt-3 flex-col`}>
          <p>{action.error}</p>
          <button type="button" className="font-semibold underline" onClick={onReload}>Recargar incidencia para comprobar el estado</button>
        </div>
      )}
      {action.actions.length > 0 && (
        <form className="mt-3 space-y-3" onSubmit={(event) => { event.preventDefault(); void action.submit(); }}>
          {action.actions.length > 1 && (
            <div role="group" aria-label="Transición de estado" className="flex flex-wrap gap-2">
              {action.actions.map((status) => (
                <button key={status} type="button" aria-pressed={action.action === status} disabled={action.saving || action.requiresReload}
                  className="rounded border border-zinc-300 px-3 py-1.5 text-sm aria-pressed:border-zinc-900 dark:border-zinc-700 dark:aria-pressed:border-white"
                  onClick={() => action.setSelected(status)}>{STATUS_ACTION_LABELS[status]}</button>
              ))}
            </div>
          )}
          <label className="block text-sm font-medium" htmlFor="status-action-cause">Motivo del cambio de estado</label>
          <textarea id="status-action-cause" value={action.cause} required disabled={action.saving || action.requiresReload}
            onChange={(event) => action.setCause(event.target.value)} rows={3}
            className="w-full rounded-md border border-zinc-300 bg-white p-2 text-sm dark:border-zinc-700 dark:bg-zinc-950" />
          <button type="submit" disabled={!action.canSubmit} className={`${BTN_PRIMARY_CLASS} h-9 px-3 text-sm disabled:opacity-50`}>
            {action.saving ? 'Guardando.' : action.action ? STATUS_ACTION_LABELS[action.action] : 'Selecciona un cambio'}
          </button>
        </form>
      )}
    </section>
  );
}
