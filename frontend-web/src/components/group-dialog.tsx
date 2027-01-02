import { useRef, type ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

import { ALERT_CLASSES, BTN_PRIMARY_CLASS, BTN_SECONDARY_CLASS, FLOATING_PANEL_CLASS } from '../constants/incident-styles';
import { useDialogDismiss } from '../hooks/use-dialog-dismiss';
import { MAX_GROUP_REASON_LENGTH } from '../hooks/use-group-mutation';

interface GroupDialogProps {
  title: string;
  wide?: boolean;
  reason: string;
  onReasonChange: (reason: string) => void;
  saving: boolean;
  error: string | null;
  onReload: () => void;
  canSubmit: boolean;
  submitLabel: string;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}

// Diálogo común de unir y separar: contenido, motivo obligatorio, error y confirmación.
export function GroupDialog({
  title, wide = false, reason, onReasonChange, saving, error, onReload, canSubmit, submitLabel, onSubmit, onClose, children,
}: GroupDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeUnlessSaving = () => { if (!saving) onClose(); };
  useDialogDismiss(true, closeUnlessSaving, { containerRef: dialogRef });

  return (
    <div className="up-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-3 backdrop-blur-sm dark:bg-black/60 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-dialog-title"
        tabIndex={-1}
        className={`${FLOATING_PANEL_CLASS} up-modal-panel flex max-h-full w-full flex-col ${wide ? 'max-w-3xl' : 'max-w-md'}`}
      >
        <h2 id="group-dialog-title" className="border-b border-zinc-200/80 px-5 py-3.5 text-base font-semibold tracking-tight text-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
          {title}
        </h2>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => { event.preventDefault(); void onSubmit(); }}
        >
          <div className="up-scroll-pane min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {children}
            <div>
              <label htmlFor="group-reason" className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Motivo
              </label>
              <textarea
                id="group-reason"
                value={reason}
                required
                maxLength={MAX_GROUP_REASON_LENGTH}
                disabled={saving}
                onChange={(event) => onReasonChange(event.target.value)}
                rows={3}
                className="w-full resize-y rounded-md border border-zinc-300/80 bg-white p-2.5 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 dark:border-zinc-700/80 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-100/15"
              />
            </div>
          </div>
          <div className="border-t border-zinc-200/80 px-5 py-3.5 dark:border-zinc-800">
            {error && (
              <div role="alert" className={`${ALERT_CLASSES.red} mb-3`}>
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
                <div>
                  <p className="font-medium">{error}</p>
                  <button type="button" onClick={onReload} className="mt-1.5 font-semibold underline">Recargar datos</button>
                </div>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={closeUnlessSaving} disabled={saving} className={`${BTN_SECONDARY_CLASS} h-9 px-3.5 text-xs`}>
                Cancelar
              </button>
              <button type="submit" disabled={!canSubmit} className={`${BTN_PRIMARY_CLASS} h-9 px-3.5 text-xs`}>
                {saving ? 'Guardando…' : submitLabel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
