import { useRef } from 'react';
import { LogOut } from 'lucide-react';

import { BTN_SECONDARY_CLASS, FLOATING_PANEL_CLASS } from '../constants/incident-styles';
import { useDialogDismiss } from '../hooks/use-dialog-dismiss';

interface LogoutModalProps {
  onCancel: () => void;
  onConfirm: () => void;
}

export function LogoutModal({ onCancel, onConfirm }: LogoutModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useDialogDismiss(true, onCancel, {
    containerRef: dialogRef,
    initialFocusRef: cancelButtonRef,
  });

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-modal-title"
      tabIndex={-1}
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
      className="up-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4 backdrop-blur-sm dark:bg-black/60"
    >
      <div className={`${FLOATING_PANEL_CLASS} up-modal-panel w-full max-w-sm p-5`}>
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-zinc-200/90 bg-zinc-100 text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-800 dark:text-zinc-200">
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id="logout-modal-title" className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              ¿Cerrar sesión en Pulsador Urbano?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Se cerrará tu sesión activa en este navegador y se descartarán los cambios sin guardar.
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-end gap-2 border-t border-zinc-200/70 pt-3.5 dark:border-zinc-800">
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={onCancel}
            className={`${BTN_SECONDARY_CLASS} h-8 px-3 text-xs`}
          >
            Permanecer en la sesión
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="up-pressable inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-red-700 px-3 text-xs font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 dark:bg-red-700 dark:hover:bg-red-600"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Confirmar y cerrar sesión</span>
          </button>
        </div>
      </div>
    </div>
  );
}
