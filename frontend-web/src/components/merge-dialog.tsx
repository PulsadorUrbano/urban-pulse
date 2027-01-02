import { resolveBackendAssetUrl } from '../constants/config';
import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/incident-labels';
import { ALERT_CLASSES, BADGE_BASE_CLASS, PRIORITY_BADGE_CLASSES, STATUS_BADGE_CLASSES } from '../constants/incident-styles';
import { useIncidentMerge } from '../hooks/use-incident-merge';
import type { IncidentDetail } from '../types/incident';
import type { DuplicateCandidate, MergeResult } from '../types/incident-group';
import { formatDateTime } from '../utils/format-date';
import { GroupDialog } from './group-dialog';

interface MergeDialogProps {
  candidate: DuplicateCandidate;
  token: string;
  onMerged: (result: MergeResult) => void;
  onClose: () => void;
  onLogout: () => void;
}

const MAX_THUMBNAILS = 3;

function PrincipalOption({ incident, selected, disabled, onSelect }: {
  incident: IncidentDetail;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={`flex min-w-0 cursor-pointer flex-col gap-2 rounded-md border p-3 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-zinc-900 dark:focus-within:outline-zinc-100 ${
        selected ? 'border-zinc-900 dark:border-zinc-100' : 'border-zinc-200/90 dark:border-zinc-800'
      }`}
    >
      <span className="flex items-start gap-2">
        <input
          type="radio"
          name="principal"
          checked={selected}
          disabled={disabled}
          onChange={onSelect}
          className="mt-0.5 h-4 w-4 shrink-0 accent-zinc-900 dark:accent-zinc-100"
        />
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold text-zinc-900 dark:text-zinc-100">{incident.title}</span>
          <span className="text-xs text-zinc-600 dark:text-zinc-400">{selected ? 'Será la principal' : 'Será la hija'}</span>
        </span>
      </span>
      <span className="flex flex-wrap gap-1.5">
        <span className={`${BADGE_BASE_CLASS} ${STATUS_BADGE_CLASSES[incident.status]}`}>{STATUS_LABELS[incident.status]}</span>
        <span className={`${BADGE_BASE_CLASS} ${PRIORITY_BADGE_CLASSES[incident.priority]}`}>
          Prioridad {PRIORITY_LABELS[incident.priority].toLowerCase()}
        </span>
      </span>
      <span className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
        {formatDateTime(incident.createdAt)} · {incident.category ?? 'Sin categoría'}
      </span>
      <span className="break-words text-xs text-zinc-700 dark:text-zinc-300">
        {incident.description ?? 'El ciudadano no añadió descripción.'}
      </span>
      {incident.images.length > 0 && (
        <span className="flex gap-2">
          {incident.images.slice(0, MAX_THUMBNAILS).map((image, index) => (
            <img
              key={image.id}
              src={resolveBackendAssetUrl(image.url)}
              alt={`Foto ${index + 1} de «${incident.title}»`}
              className="h-20 w-20 rounded border border-zinc-200/90 object-cover dark:border-zinc-800"
            />
          ))}
        </span>
      )}
    </label>
  );
}

export function MergeDialog({ candidate, token, onMerged, onClose, onLogout }: MergeDialogProps) {
  const merge = useIncidentMerge({ candidate, token, onMerged, onLogout });
  return (
    <GroupDialog
      title="Unir incidencias"
      wide
      reason={merge.reason}
      onReasonChange={merge.setReason}
      saving={merge.saving}
      error={merge.loadError ?? merge.error}
      onReload={merge.reload}
      canSubmit={merge.canSubmit}
      submitLabel="Unir incidencias"
      onSubmit={merge.submit}
      onClose={onClose}
    >
      {merge.loading && <p role="status" className="text-xs text-zinc-600 dark:text-zinc-400">Cargando incidencias…</p>}
      {merge.principal && merge.child && (
        <>
          <fieldset>
            <legend className="mb-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">¿Cuál será la principal?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {merge.incidents.map((incident) => (
                <PrincipalOption
                  key={incident.id}
                  incident={incident}
                  selected={incident.id === merge.principal?.id}
                  disabled={merge.saving}
                  onSelect={() => merge.setPrincipalId(incident.id)}
                />
              ))}
            </div>
          </fieldset>
          <p className={ALERT_CLASSES.amber}>
            La hija tomará el estado, la prioridad y la asignación de la principal, y seguirá sus cambios. Quien la
            comunicó la conserva y recibe sus avisos. Podrás separarla más adelante.
          </p>
        </>
      )}
    </GroupDialog>
  );
}
