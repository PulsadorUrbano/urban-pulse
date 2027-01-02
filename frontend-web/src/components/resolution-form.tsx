import { AlertCircle, CheckCircle2, XCircle } from 'lucide-react';

import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/incident-labels';
import {
  ALERT_CLASSES,
  BTN_PRIMARY_CLASS,
  PANEL_CLASS,
  PRIORITY_DOT_CLASSES,
} from '../constants/incident-styles';
import { MIN_JUSTIFICATION_LENGTH, type useIncidentValidation } from '../hooks/use-incident-validation';
import { REJECT_REASONS, type IncidentDetail, type IncidentPriority } from '../types/incident';

interface ResolutionFormProps {
  incident: IncidentDetail;
  validation: ReturnType<typeof useIncidentValidation>;
}

const PRIORITY_OPTIONS: readonly {
  value: IncidentPriority;
  hint: string;
  activeClass: string;
}[] = [
  {
    value: 'low',
    hint: 'Normal',
    activeClass:
      'border-zinc-900 bg-white text-zinc-900 ring-1 ring-zinc-900/15 dark:border-zinc-200 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-100/15',
  },
  {
    value: 'medium',
    hint: 'Programada',
    activeClass:
      'border-amber-600 bg-white text-zinc-900 ring-1 ring-amber-600/20 dark:border-amber-500 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-amber-500/20',
  },
  {
    value: 'high',
    hint: 'Urgente',
    activeClass:
      'border-red-700 bg-white text-zinc-900 ring-1 ring-red-700/20 dark:border-red-500 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-red-500/20',
  },
];

export function ResolutionForm({ incident, validation }: ResolutionFormProps) {
  const {
    decision,
    handleDecisionSelect,
    selectedPriority,
    setSelectedPriority,
    rejectReason,
    setRejectReason,
    justification,
    setJustification,
    handleSubmit,
    submitting,
    submitError,
    requiresReload,
    reset,
  } = validation;

  // El formulario solo se ofrece mientras la incidencia está pendiente, o para reintentar
  // la prioridad si la validación quedó a medias en esta misma sesión.
  const canResolve =
    incident.status === 'reported' ||
    incident.status === 'validated';

  const trimmedLength = justification.trim().length;
  const meetsMinLength = trimmedLength >= MIN_JUSTIFICATION_LENGTH;

  return (
    <div className={`${PANEL_CLASS} flex flex-1 flex-col p-4 sm:p-5`}>
      <h2 className="mb-3 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
        {incident.status === 'validated' ? 'Prioridad de incidencia' : 'Validación administrativa'}
      </h2>

      {!canResolve ? (
        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          Esta incidencia ya está <span className="font-medium text-zinc-900 dark:text-zinc-100">{STATUS_LABELS[incident.status].toLowerCase()}</span>; solo se pueden resolver las pendientes de validar.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1 rounded-md border border-zinc-200/90 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              aria-pressed={decision === 'validate'}
              onClick={() => handleDecisionSelect('validate')}
              disabled={submitting || requiresReload}
              className={`up-pressable inline-flex h-9 items-center justify-center gap-1.5 rounded border px-3 text-xs font-semibold ${
                decision === 'validate'
                  ? 'border-emerald-700/70 bg-white text-zinc-900 shadow-sm dark:border-emerald-500/70 dark:bg-zinc-900 dark:text-zinc-100'
                  : 'border-transparent text-zinc-700 hover:bg-white/75 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <CheckCircle2
                className={`h-4 w-4 ${decision === 'validate' ? 'text-emerald-700 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'}`}
                aria-hidden="true"
              />
              <span>{incident.status === 'validated' ? 'Cambiar prioridad' : 'Proceder'}</span>
            </button>

            <button
              type="button"
              aria-pressed={decision === 'reject'}
              disabled={incident.status !== 'reported' || submitting || requiresReload}
              onClick={() => handleDecisionSelect('reject')}
              className={`up-pressable inline-flex h-9 items-center justify-center gap-1.5 rounded border px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                decision === 'reject'
                  ? 'border-red-700/70 bg-white text-zinc-900 shadow-sm dark:border-red-500/70 dark:bg-zinc-900 dark:text-zinc-100'
                  : 'border-transparent text-zinc-700 hover:bg-white/75 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <XCircle
                className={`h-4 w-4 ${decision === 'reject' ? 'text-red-700 dark:text-red-400' : 'text-zinc-500 dark:text-zinc-400'}`}
                aria-hidden="true"
              />
              <span>Descartar</span>
            </button>
          </div>

          {!decision && (
            <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              {incident.status === 'validated' ? 'Consulta la prioridad guardada y corrígela si procede, sin repetir la validación.' : 'Selecciona si procede tramitar la incidencia o descartarla.'}
            </p>
          )}

          {decision && (
            <div className="up-enter mt-4 space-y-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
              {decision === 'validate' && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Nivel de urgencia
                  </p>
                  <div
                    role="radiogroup"
                    aria-label="Nivel de urgencia"
                    className="grid grid-cols-3 gap-2"
                  >
                    {PRIORITY_OPTIONS.map((option) => {
                      const active = selectedPriority === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSelectedPriority(option.value)}
                          className={`up-pressable flex flex-col gap-0.5 rounded-md border px-3 py-2 text-left ${
                            active
                              ? option.activeClass
                              : 'border-zinc-200/90 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100/70 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/60'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                            <span
                              className={`h-2 w-2 rounded-full ${PRIORITY_DOT_CLASSES[option.value]}`}
                              aria-hidden="true"
                            />
                            <span>{PRIORITY_LABELS[option.value]}</span>
                          </span>
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">{option.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {decision === 'reject' && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Causa del descarte
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {REJECT_REASONS.map((reason) => {
                      const active = rejectReason === reason;
                      return (
                        <button
                          key={reason}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setRejectReason(reason)}
                          className={`up-pressable flex items-center gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium ${
                            active
                              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                              : 'border-zinc-200/90 bg-zinc-50 text-zinc-700 hover:bg-zinc-100/80 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              active ? 'bg-current' : 'bg-zinc-300 dark:bg-zinc-600'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 leading-snug">{reason}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="justification" className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Justificación técnica
                  </label>
                  <span
                    className={`text-[11px] font-medium tabular-nums ${
                      meetsMinLength
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {trimmedLength} / {MIN_JUSTIFICATION_LENGTH} mín.
                  </span>
                </div>
                <textarea
                  id="justification"
                  value={justification}
                  onChange={(event) => setJustification(event.target.value)}
                  placeholder="Describe brevemente el motivo de la resolución…"
                  rows={3}
                  className="w-full resize-y rounded-md border border-zinc-300/80 bg-white p-2.5 text-sm leading-relaxed text-zinc-900 placeholder-zinc-400 transition-colors focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 dark:border-zinc-700/80 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-zinc-300 dark:focus:ring-zinc-100/15"
                />

                {submitError && (
                  <div role="alert" className={`${ALERT_CLASSES.red} mt-3`}>
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
                    <div><p className="font-medium">{submitError}</p>{requiresReload && <button type="button" className="mt-2 underline" onClick={reset}>Recargar incidencia</button>}</div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={submitting || requiresReload || !decision || !meetsMinLength}
                  className={`${BTN_PRIMARY_CLASS} mt-3 h-9 w-full px-4 text-xs`}
                >
                  {submitting
                    ? 'Procesando…'
                    : decision === 'validate'
                      ? (incident.status === 'validated' ? 'Guardar prioridad' : 'Confirmar validación')
                      : 'Confirmar descarte'}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
