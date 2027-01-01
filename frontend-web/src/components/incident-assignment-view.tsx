import { useEffect } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2 } from 'lucide-react';

import {
  ALERT_CLASSES,
  BTN_PRIMARY_CLASS,
  CONTROL_BASE_CLASS,
  PANEL_CLASS,
} from '../constants/incident-styles';
import { useIncidentAssignment, type AssignmentMode } from '../hooks/use-incident-assignment';
import type { IncidentDetail } from '../types/incident';

interface IncidentAssignmentViewProps {
  incident: IncidentDetail;
  mode: AssignmentMode;
  disabled?: boolean;
  onSaved: (incident: IncidentDetail) => void;
  onSavingChange?: (saving: boolean) => void;
  onReload?: () => void;
  onLogout?: () => void;
}

interface AssignmentSelectProps {
  label: string;
  value: string | null;
  options: readonly { id: string; name: string }[];
  disabled: boolean;
  requiredPlaceholder?: string;
  onChange: (id: string | null) => void;
}

const SELECT_CLASS = `mt-1 w-full px-2.5 ${CONTROL_BASE_CLASS} up-select`;

function AssignmentSelect({ label, value, options, disabled, requiredPlaceholder, onChange }: AssignmentSelectProps) {
  const required = requiredPlaceholder !== undefined;

  return (
    <label className="flex flex-col text-xs font-medium text-zinc-600 dark:text-zinc-400">
      {label}
      <select
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        disabled={disabled}
        required={required}
        className={SELECT_CLASS}
      >
        <option value="" disabled={required}>{requiredPlaceholder ?? 'Sin asignar'}</option>
        {value && !options.some((item) => item.id === value) && <option value={value}>Fuera del catálogo</option>}
        {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
  );
}

function assignmentName(id: string | null, options: readonly { id: string; name: string }[]): string {
  if (!id) return 'Sin asignar';
  return options.find((item) => item.id === id)?.name ?? 'Fuera del catálogo';
}

export function IncidentAssignmentView({
  incident, mode, disabled = false, onSaved, onSavingChange, onReload, onLogout,
}: IncidentAssignmentViewProps) {
  const assignment = useIncidentAssignment(incident, mode, disabled, onSaved, onSavingChange);
  const { options, selection, accessStatus, saving } = assignment;
  useEffect(() => { if (accessStatus === 401) onLogout?.(); }, [accessStatus, onLogout]);
  const controlsDisabled = disabled || saving || assignment.requiresReload || accessStatus !== null;

  return (
    <section
      className={`${PANEL_CLASS} p-4 sm:p-5`}
      aria-labelledby="assignment-heading"
    >
      <h3 id="assignment-heading" className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
        Asignación
      </h3>
      {assignment.loading && (
        <p role="status" className="mt-2.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Cargando catálogo…
        </p>
      )}
      {assignment.error && (
        <div className={`${ALERT_CLASSES.red} mt-3`}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p role="alert" className="font-medium">{assignment.error}</p>
            <div className="mt-1.5 flex flex-wrap gap-3">
              {assignment.catalogError && accessStatus === null && (
                <button type="button" onClick={assignment.retryCatalog} className="font-semibold underline">
                  Reintentar catálogo
                </button>
              )}
              {assignment.requiresReload && onReload && (
                <button type="button" onClick={onReload} className="font-semibold underline">
                  Recargar incidencia
                </button>
              )}
              {accessStatus === 401 && onLogout && (
                <button type="button" onClick={onLogout} className="font-semibold underline">
                  Volver al acceso
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {options && (
        <>
          <p className="mt-2.5 rounded-md border border-zinc-200/80 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400">
            Actual: <span className="font-medium text-zinc-900 dark:text-zinc-100">{assignmentName(incident.departmentId, options.departments)}</span>
            {' · '}<span className="font-medium text-zinc-900 dark:text-zinc-100">{assignmentName(incident.teamId, options.teams)}</span>
            {' · '}<span className="font-medium text-zinc-900 dark:text-zinc-100">{assignmentName(incident.technicianId, options.technicians)}</span>
          </p>
          {options.departments.length === 0 && (
            <div role="status" className={`${ALERT_CLASSES.amber} mt-3`}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <p className="font-medium">El catálogo no contiene departamentos asignables.</p>
            </div>
          )}
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <AssignmentSelect
              label="Departamento"
              value={selection.departmentId}
              options={options.departments}
              disabled={controlsDisabled || assignment.departmentLocked}
              requiredPlaceholder="Selecciona departamento"
              onChange={assignment.setDepartment}
            />
            <AssignmentSelect
              label="Equipo"
              value={selection.teamId}
              options={assignment.teams}
              disabled={controlsDisabled || !selection.departmentId}
              requiredPlaceholder="Selecciona equipo"
              onChange={assignment.setTeam}
            />
            <AssignmentSelect
              label="Técnico"
              value={selection.technicianId}
              options={assignment.technicians}
              disabled={controlsDisabled || !selection.teamId}
              onChange={assignment.setTechnician}
            />
          </div>
          {selection.departmentId && assignment.teams.length === 0 && <p role="status" className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">No hay equipos asignables en este departamento.</p>}
          {selection.teamId && assignment.technicians.length === 0 && <p role="status" className="mt-2 text-xs text-zinc-600 dark:text-zinc-400">El equipo no tiene técnicos asignables.</p>}
          <label className="mt-3 block text-xs font-medium text-zinc-600 dark:text-zinc-400">
            Comentarios adicionales <span className="font-normal text-zinc-500 dark:text-zinc-400">(opcional)</span>
            <textarea
              value={assignment.comments}
              onChange={(event) => assignment.setComments(event.target.value)}
              disabled={controlsDisabled}
              rows={2}
              className="mt-1 block w-full rounded-md border border-zinc-300/80 bg-white px-3 py-2 text-sm text-zinc-900 transition-colors focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 disabled:cursor-not-allowed disabled:opacity-55 dark:border-zinc-700/80 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-300 dark:focus:ring-zinc-100/15"
            />
          </label>
          <button
            type="button"
            onClick={() => void assignment.save()}
            disabled={!assignment.canSave}
            className={`${BTN_PRIMARY_CLASS} mt-3 h-9 px-4 text-xs`}
          >
            {saving ? 'Guardando…' : 'Guardar asignación'}
          </button>
          {assignment.saved && (
            <div role="status" className={`${ALERT_CLASSES.emerald} mt-3`}>
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <p className="font-medium">
                {import.meta.env.DEV && !('token' in mode) ? 'Asignación de demostración guardada en memoria.' : 'Asignación guardada.'}
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
