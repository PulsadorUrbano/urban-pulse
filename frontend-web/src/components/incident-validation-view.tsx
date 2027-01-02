import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  LogOut,
  MapPin,
  RefreshCw,
  Tag,
} from 'lucide-react';

import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/incident-labels';
import {
  ALERT_CLASSES,
  BADGE_BASE_CLASS,
  BTN_PRIMARY_CLASS,
  BTN_SECONDARY_CLASS,
  NEUTRAL_BADGE_CLASS,
  PANEL_CLASS,
  PRIORITY_BADGE_CLASSES,
  PRIORITY_DOT_CLASSES,
  STATUS_BADGE_CLASSES,
  STATUS_DOT_CLASSES,
} from '../constants/incident-styles';
import { useIncidentValidation } from '../hooks/use-incident-validation';
import { canEditAssignment } from '../types/assignment';
import { canAssignIncident, isAdministrativeRole, type SessionUser } from '../types/user';
import { formatDateTime } from '../utils/format-date';
import { getIncidentStatusActions } from '../utils/incident-status-actions';
import { AppHeader } from './app-header';
import { IncidentAssignmentView } from './incident-assignment-view';
import { IncidentGallery } from './incident-gallery';
import { IncidentGroupNotice, IncidentGroupSection } from './incident-group-section';
import { IncidentStatusAction } from './incident-status-action';
import { LogoutModal } from './logout-modal';
import { ResolutionForm } from './resolution-form';
import { UrbanContextList } from './urban-context-list';

interface IncidentValidationViewProps {
  incidentId: string | null;
  user: SessionUser;
  token: string | null;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  onBack?: () => void;
  onOpenIncident?: (id: string) => void;
}

function ValidationShell({
  user, isDarkMode, onToggleTheme, onBack, onLogout, showLogoutModal, onOpenLogout, onCloseLogout, rightMeta, children,
}: {
  user: SessionUser;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onBack?: () => void;
  onLogout: () => void;
  showLogoutModal: boolean;
  onOpenLogout: () => void;
  onCloseLogout: () => void;
  rightMeta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen w-full flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <AppHeader
        user={user}
        isDarkMode={isDarkMode}
        onToggleTheme={onToggleTheme}
        onRequestLogout={onOpenLogout}
        maxWidthClass="max-w-6xl"
      />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-3.5 sm:px-5">
        {(onBack || rightMeta) && (
          <nav
            aria-label="Navegación de incidencias"
            className="mb-3 flex flex-wrap items-center justify-between gap-2"
          >
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className={`${BTN_SECONDARY_CLASS} h-8 px-2.5 text-xs`}
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Volver al listado</span>
              </button>
            ) : (
              <span />
            )}
            {rightMeta}
          </nav>
        )}
        {children}
      </main>
      {showLogoutModal && (
        <LogoutModal
          onCancel={onCloseLogout}
          onConfirm={() => {
            onCloseLogout();
            onLogout();
          }}
        />
      )}
    </div>
  );
}

export function IncidentValidationView({
  incidentId, user, token, isDarkMode, onToggleTheme, onLogout, onBack, onOpenIncident,
}: IncidentValidationViewProps) {
  const validation = useIncidentValidation(incidentId, user.source === 'backend' ? token : null);
  const { incident, loading, loadError, outcome, reset } = validation;
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [statusSaved, setStatusSaved] = useState(false);
  const [splitTitle, setSplitTitle] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [copiedCivicId, setCopiedCivicId] = useState(false);
  const assignmentToken = user.source === 'backend' && canAssignIncident(user.role) ? token : null;
  const administrativeToken = user.source === 'backend' && isAdministrativeRole(user.role) ? token : null;

  const loadedId = incident?.id;
  useEffect(() => { if (!loading && loadedId) titleRef.current?.focus(); }, [loading, loadedId]);
  useEffect(() => { if (validation.accessStatus === 401) onLogout(); }, [validation.accessStatus, onLogout]);

  useEffect(() => {
    if (!copiedCivicId) return;
    const timer = window.setTimeout(() => setCopiedCivicId(false), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedCivicId]);

  const handleCopyCivicId = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCivicId(true);
    } catch {
      // Sin acceso al portapapeles: el identificador sigue siendo seleccionable con un clic.
    }
  };

  const shellProps = {
    user,
    isDarkMode,
    onToggleTheme,
    onBack,
    onLogout,
    showLogoutModal,
    onOpenLogout: () => setShowLogoutModal(true),
    onCloseLogout: () => setShowLogoutModal(false),
  };

  if (loading) {
    return (
      <ValidationShell {...shellProps}>
        <div className={`${PANEL_CLASS} mx-auto my-auto flex flex-col items-center justify-center gap-3 px-8 py-10`}>
          <div
            role="status"
            aria-label="Cargando expediente"
            className="h-6 w-6 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-zinc-100"
          />
          <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Cargando expediente…</p>
        </div>
      </ValidationShell>
    );
  }

  if (!incident) {
    return (
      <ValidationShell {...shellProps}>
        <div className={`${PANEL_CLASS} mx-auto my-auto flex max-w-md flex-col items-center p-6 text-center sm:p-8`}>
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950">
            <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-100">
            {incidentId ? (loadError ?? 'No se pudo cargar la incidencia.') : 'No hay ninguna incidencia seleccionada.'}
          </h1>
          {!incidentId && (
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              Abre la incidencia a validar con <code className="font-mono">?incidencia=&lt;id&gt;</code> en la URL.
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {incidentId && (
              <button
                type="button"
                onClick={reset}
                className={`${BTN_PRIMARY_CLASS} h-9 px-3.5 text-xs`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reintentar
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className={`${BTN_SECONDARY_CLASS} h-9 px-3.5 text-xs`}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </ValidationShell>
    );
  }

  const { latitude, longitude, accuracy } = incident.location;
  const hasAssignedPriority = incident.status !== 'reported' && incident.status !== 'rejected';
  const priorityClass = hasAssignedPriority
    ? `${BADGE_BASE_CLASS} justify-self-start ${PRIORITY_BADGE_CLASSES[incident.priority]}`
    : `${NEUTRAL_BADGE_CLASS} justify-self-start`;
  // Una incidencia hija sigue a su principal: el backend rechaza cualquier cambio directo.
  const isChild = Boolean(incident.principalId);
  const childrenCount = incident.childrenCount ?? 0;
  const statusActions = token && !isChild ? getIncidentStatusActions(user, incident) : [];
  const hasAdminPanel = !isChild && Boolean(administrativeToken || (assignmentToken && canEditAssignment(incident.status)) || statusActions.length);

  return (
    <ValidationShell
      {...shellProps}
      rightMeta={
        <span className="select-all font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
          Expediente · {incident.id}
        </span>
      }
    >
      {/* Cabecera compacta de un solo vistazo: título, estado, prioridad, categoría y ubicación */}
      <section className={`${PANEL_CLASS} mb-3.5 px-5 py-3.5`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 ref={titleRef} tabIndex={-1} className="break-words text-xl font-bold tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-100">
              {incident.title}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className={NEUTRAL_BADGE_CLASS}>
                <span className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[incident.status]}`} aria-hidden="true" />
                <span>{STATUS_LABELS[incident.status]}</span>
              </span>
              {hasAssignedPriority && (
                <span className={NEUTRAL_BADGE_CLASS}>
                  <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_DOT_CLASSES[incident.priority]}`} aria-hidden="true" />
                  <span>Prioridad {PRIORITY_LABELS[incident.priority].toLowerCase()}</span>
                </span>
              )}
              {childrenCount > 0 && (
                <span className={NEUTRAL_BADGE_CLASS}>
                  <Layers className="h-3 w-3 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <span>Agrupa {childrenCount} {childrenCount === 1 ? 'incidencia más' : 'incidencias más'}</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">
                <Tag className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                <span>{incident.category ?? 'Sin categoría'}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                <Calendar className="h-3.5 w-3.5 text-zinc-400" aria-hidden="true" />
                <span>{formatDateTime(incident.createdAt)}</span>
              </span>
            </div>
          </div>

          {latitude !== null && longitude !== null && (
            <a
              href={`https://maps.google.com/?q=${latitude},${longitude}`}
              target="_blank"
              rel="noreferrer"
              className={`${BTN_SECONDARY_CLASS} h-8 shrink-0 px-2.5 text-xs`}
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Abrir mapa</span>
              <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
            </a>
          )}
        </div>
      </section>

      {incident.principalId && (
        <IncidentGroupNotice principalId={incident.principalId} onOpenIncident={onOpenIncident} />
      )}
      {splitTitle && (
        <p role="status" className={`${ALERT_CLASSES.emerald} mb-3`}>
          «{splitTitle}» se ha separado y vuelve a gestionarse por su cuenta.
        </p>
      )}
      {statusSaved && !statusActions.length && <p role="status" className={`${ALERT_CLASSES.emerald} mb-3`}>Estado actualizado correctamente.</p>}
      {/* Bloque principal simétrico: evidencia y descripción a la izquierda; gestión técnica a la derecha */}
      <div
        className={`grid gap-4 ${
          hasAdminPanel ? 'lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] lg:items-stretch' : 'grid-cols-1'
        }`}
      >
        <section className={`${PANEL_CLASS} flex min-w-0 flex-col overflow-hidden`}>
          <IncidentGallery
            embedded
            title={incident.title}
            images={incident.images}
            onRefreshImages={validation.refreshImages}
          />

          <div className="flex flex-1 flex-col border-t border-zinc-200/80 px-5 py-4 dark:border-zinc-800">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Descripción del ciudadano
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              {incident.description ?? 'El ciudadano no añadió descripción.'}
            </p>
          </div>
        </section>

        {hasAdminPanel && (
          <section className="flex min-w-0 flex-col gap-3.5">
            {outcome && (
              <div role="status" className={ALERT_CLASSES.emerald}>
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <p className="font-medium">
                  {outcome === 'validated' ? 'Incidencia validada y prioridad guardada.' : 'Incidencia descartada.'}
                </p>
              </div>
            )}
            {administrativeToken && <fieldset disabled={assignmentSaving || validation.submitting} className="flex min-w-0 flex-1 flex-col">
              <ResolutionForm incident={incident} validation={validation} />
            </fieldset>}
            {token && <IncidentStatusAction user={user} incident={incident} token={token} onSaved={(updated) => { setStatusSaved(true); validation.setIncident(updated); }} onReload={() => { setStatusSaved(false); reset(); }} onLogout={onLogout} />}
            {assignmentToken && canEditAssignment(incident.status) && (
              <IncidentAssignmentView
                incident={incident}
                mode={{ token: assignmentToken, departmentLocked: user.role === 'department' }}
                disabled={validation.submitting || validation.requiresReload || validation.accessStatus === 403}
                onSaved={validation.setIncident}
                onSavingChange={setAssignmentSaving}
                onReload={reset}
                onLogout={onLogout}
              />
            )}
          </section>
        )}
      </div>

      {token && childrenCount > 0 && (
        <IncidentGroupSection
          // Los cambios de la principal se aplican también a sus hijas: hay que volver a leerlas.
          key={[incident.status, incident.priority, incident.departmentId, incident.teamId, incident.technicianId].join()}
          principalId={incident.id}
          token={token}
          canSplit={administrativeToken !== null}
          disabled={assignmentSaving || validation.submitting}
          onOpenIncident={onOpenIncident}
          onSplit={(title) => { setSplitTitle(title); reset(); }}
          onLogout={onLogout}
        />
      )}

      {incident.urbanContext && (
        <section className={`${PANEL_CLASS} mt-4 px-5 py-4`} aria-labelledby="urban-context-heading">
          <h2 id="urban-context-heading" className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Contexto al registrarla
          </h2>
          <UrbanContextList context={incident.urbanContext} />
        </section>
      )}

      {/* Ficha completa de datos del expediente a todo el ancho, en 3 filas simétricas de 2 columnas */}
      <section className={`${PANEL_CLASS} mt-4 overflow-hidden`}>
        <div className="border-b border-zinc-200/80 bg-zinc-50/70 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-950/50">
          <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Datos del expediente
          </h2>
        </div>
        <dl className="divide-y divide-zinc-200/80 text-xs dark:divide-zinc-800">
          <div className="grid grid-cols-1 divide-y divide-zinc-200/80 dark:divide-zinc-800 md:grid-cols-2 md:divide-x md:divide-y-0">
            <div className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3 px-5 py-3">
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">Estado</dt>
              <dd className={`${BADGE_BASE_CLASS} justify-self-start ${STATUS_BADGE_CLASSES[incident.status]}`}>
                {STATUS_LABELS[incident.status]}
              </dd>
            </div>
            <div className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3 px-5 py-3">
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">Prioridad</dt>
              <dd className={priorityClass}>
                {hasAssignedPriority ? PRIORITY_LABELS[incident.priority] : 'Sin asignar'}
              </dd>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-zinc-200/80 dark:divide-zinc-800 md:grid-cols-2 md:divide-x md:divide-y-0">
            <div className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3 px-5 py-3">
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">Categoría</dt>
              <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                {incident.category ?? 'Sin categoría'}
              </dd>
            </div>
            <div className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3 px-5 py-3">
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">Fecha de registro</dt>
              <dd className="font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
                {formatDateTime(incident.createdAt)}
              </dd>
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-zinc-200/80 dark:divide-zinc-800 md:grid-cols-2 md:divide-x md:divide-y-0">
            <div className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3 px-5 py-3">
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">Ubicación</dt>
              <dd className="font-mono text-xs tabular-nums text-zinc-900 dark:text-zinc-100">
                {latitude !== null && longitude !== null
                  ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}${accuracy !== null ? ` (±${Math.round(accuracy)} m)` : ''}`
                  : 'Sin ubicación'}
              </dd>
            </div>
            <div className="grid grid-cols-[140px_minmax(0,1fr)] items-center gap-3 px-5 py-3">
              <dt className="font-medium text-zinc-500 dark:text-zinc-400">ID del ciudadano</dt>
              <dd className="flex flex-wrap items-center justify-between gap-2">
                <code className="min-w-0 select-all break-all font-mono text-xs text-zinc-800 dark:text-zinc-200">
                  {incident.civicId}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyCivicId(incident.civicId)}
                  aria-label="Copiar identificador del ciudadano"
                  className={`${BTN_SECONDARY_CLASS} h-7 shrink-0 px-2 text-[11px]`}
                >
                  {copiedCivicId ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </dd>
            </div>
          </div>
        </dl>
      </section>
    </ValidationShell>
  );
}
