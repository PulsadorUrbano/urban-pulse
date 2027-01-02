import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, ChevronRight, List } from 'lucide-react';

import { PRIORITY_LABELS, STATUS_LABELS } from '../constants/incident-labels';
import {
  ALERT_CLASSES,
  BTN_SECONDARY_CLASS,
  NEUTRAL_BADGE_CLASS,
  PANEL_CLASS,
  PRIORITY_BADGE_CLASSES,
  STATUS_DOT_CLASSES,
} from '../constants/incident-styles';
import { useIncidentCategories } from '../hooks/use-incident-categories';
import { useIncidentFilters } from '../hooks/use-incident-filters';
import { useMapIncidents } from '../hooks/use-map-incidents';
import type { IncidentMapViewport, IncidentMapViewState } from '../types/incident-map';
import { canReadIncidentDetail, canViewIncidentList, canViewIncidentMap, type SessionUser } from '../types/user';
import { toPageFilters } from '../utils/incident-filters';
import { AppHeader } from './app-header';
import { IncidentFilters } from './incident-filters';
import { IncidentMapPanel } from './incident-map-panel';
import { LogoutModal } from './logout-modal';

interface IncidentListViewProps {
  active?: boolean;
  user: SessionUser;
  token: string | null;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  onOpenIncident: (id: string) => void;
  onOpenAssignmentDemo?: () => void;
  onOpenAudit?: () => void;
  onOpenDuplicates?: () => void;
}

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5] as const;

export function IncidentListView({
  active = true, user, token: sessionToken, isDarkMode, onToggleTheme, onLogout, onOpenIncident, onOpenAssignmentDemo, onOpenAudit, onOpenDuplicates,
}: IncidentListViewProps) {
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const canViewGlobalList = canViewIncidentList(user.role);
  const canViewMap = canViewIncidentMap(user.role);
  const accessToken = user.source === 'backend' && canViewMap ? sessionToken : null;
  // El panel conserva su estado al abrir el detalle, pero suspende las consultas de incidencias.
  const token = active ? accessToken : null;
  const canViewWorklist = ['department', 'team', 'technician'].includes(user.role);
  const listToken = canViewGlobalList || canViewWorklist ? token : null;
  const filterControls = useIncidentFilters(listToken, canViewWorklist);
  const { items, hasMore, loading, error, loadMore, retry, isActive } = filterControls;
  const categories = useIncidentCategories(Boolean(accessToken));
  const [viewport, setViewport] = useState<IncidentMapViewport | null>(null);
  const [mapView, setMapView] = useState<IncidentMapViewState | undefined>(undefined);
  const map = useMapIncidents(user, token, viewport, toPageFilters(filterControls.filters));
  useEffect(() => { if (filterControls.accessStatus === 401 || map.accessStatus === 401) onLogout(); }, [filterControls.accessStatus, map.accessStatus, onLogout]);
  const handleViewportChange = useCallback((nextViewport: IncidentMapViewport, nextView: IncidentMapViewState) => {
    setViewport(nextViewport);
    setMapView(nextView);
  }, []);

  useEffect(() => { if (active && typeof document !== 'undefined') document.getElementById('incident-list-title')?.focus(); }, [active]);
  const pendingCount = items.filter((item) => item.status === 'reported').length;
  const activeCount = items.filter(
    (item) => item.status === 'validated' || item.status === 'assigned' || item.status === 'in_progress' || item.status === 'reopened',
  ).length;
  const resolvedCount = items.filter((item) => item.status === 'resolved' || item.status === 'closed').length;
  const rejectedCount = items.filter((item) => item.status === 'rejected').length;

  return (
    <div hidden={!active}>
      <AppHeader
        user={user}
        isDarkMode={isDarkMode}
        onToggleTheme={onToggleTheme}
        onRequestLogout={() => setShowLogoutModal(true)}
        onOpenAudit={onOpenAudit}
        onOpenDuplicates={onOpenDuplicates}
      />
      <main className="mx-auto w-full max-w-[1440px] px-3 py-2.5 sm:px-5" aria-labelledby="incident-list-title">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h1
            id="incident-list-title" tabIndex={-1}
            className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"
          >
            Incidencias
          </h1>
          {listToken && (
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{items.length}</strong>{' '}
                {items.length === 1 ? 'cargada' : 'cargadas'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{canViewWorklist ? pendingCount + activeCount : pendingCount}</strong>{' '}
                {(canViewWorklist ? pendingCount + activeCount : pendingCount) === 1 ? 'pendiente' : 'pendientes'}
              </span>
              {!canViewWorklist && <>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{activeCount}</strong>{' '}
                en gestión
              </span>
              </>}
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-semibold text-zinc-900 dark:text-zinc-100">{resolvedCount}</strong>{' '}
                resueltas/cerradas
              </span>
              <span aria-hidden="true"> / </span>
              <span>{rejectedCount} descartadas</span>
              {hasMore && <span>(resultados parciales)</span>}
            </p>
          )}
        </div>

        {!token && (
          <div className={ALERT_CLASSES.amber}>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {canViewMap
                  ? 'Inicia sesión con el backend para consultar las incidencias.'
                  : 'Tu perfil no tiene acceso a estas incidencias.'}
              </p>
              {import.meta.env.DEV && canViewGlobalList && onOpenAssignmentDemo && (
                <button type="button" onClick={onOpenAssignmentDemo} className="mt-1.5 font-semibold underline">
                  Abrir demostración de asignaciones
                </button>
              )}
            </div>
          </div>
        )}

        {token && <IncidentFilters controls={filterControls} categories={categories} showSort={canViewGlobalList} />}
        {token && !canViewGlobalList && !canViewWorklist && (
          <p role="status" className="mb-2 text-xs text-zinc-600 dark:text-zinc-400">
            El listado completo todavía no está disponible para tu perfil. Consulta las incidencias de tu ámbito en el mapa y acerca el zoom para ver los puntos.
          </p>
        )}

        {token && (
          <div className="grid gap-3 lg:h-[calc(100vh-9.5rem)] lg:min-h-[480px] lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)]">
            <section aria-label="Mapa de incidencias" className="min-w-0 lg:h-full">
              <IncidentMapPanel
                data={map.data}
                loading={map.loading}
                error={map.error}
                onRetry={map.retry}
                categories={categories.items}
                onViewportChange={handleViewportChange}
                initialView={mapView}
                onOpenIncident={canReadIncidentDetail(user.role) ? onOpenIncident : undefined}
                isDarkMode={isDarkMode}
                highlightedId={highlightedId}
                onHoverIncident={setHighlightedId}
              />
            </section>

            {listToken ? <section
              aria-labelledby="incident-results-title"
              className={`${PANEL_CLASS} flex min-w-0 flex-col overflow-hidden lg:h-full`}
            >
              <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-zinc-200/80 px-3 dark:border-zinc-800/80">
                <div className="flex items-center gap-1.5">
                  <List className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <h2
                    id="incident-results-title"
                    className="text-xs font-semibold uppercase tracking-wide text-zinc-700 dark:text-zinc-300"
                  >
                    {canViewWorklist ? 'Listado de trabajo' : 'Listado'}
                  </h2>
                </div>
                <span className="text-xs font-medium tabular-nums text-zinc-500 dark:text-zinc-400">
                  {items.length} {items.length === 1 ? 'resultado' : 'resultados'}
                </span>
              </div>

              <div className="up-scroll-pane flex-1 overflow-y-auto">
                {loading && items.length === 0 && (
                  <>
                    <p role="status" className="sr-only">Cargando incidencias…</p>
                    <ul aria-hidden="true" className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                      {SKELETON_ROWS.map((row) => (
                        <li key={row} className="flex animate-pulse items-center gap-2.5 px-3 py-2.5">
                          <span className="h-2 w-2 shrink-0 rounded-full bg-zinc-200 dark:bg-zinc-800" />
                          <span className="h-3.5 flex-1 rounded-[3px] bg-zinc-200/80 dark:bg-zinc-800" />
                          <span className="h-5 w-16 shrink-0 rounded-[3px] bg-zinc-200/80 dark:bg-zinc-800" />
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {items.length > 0 && (
                  <ul className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70">
                    {items.map((incident) => {
                      const isHighlighted = highlightedId === incident.id;
                      return (
                        <li key={incident.id} className="up-row-cv">
                          <button
                            type="button"
                            onClick={() => onOpenIncident(incident.id)}
                            onMouseEnter={() => setHighlightedId(incident.id)}
                            onMouseLeave={() => setHighlightedId((current) => (current === incident.id ? null : current))}
                            onFocus={() => setHighlightedId(incident.id)}
                            onBlur={() => setHighlightedId((current) => (current === incident.id ? null : current))}
                            className={`group relative flex w-full items-center gap-2.5 px-3 py-2.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-zinc-900 dark:focus-visible:outline-zinc-100 ${
                              isHighlighted
                                ? 'bg-zinc-100/90 dark:bg-zinc-800/70'
                                : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`absolute inset-y-1.5 left-0 w-0.5 transition-opacity ${
                                isHighlighted ? 'bg-zinc-900 opacity-100 dark:bg-zinc-100' : 'opacity-0'
                              }`}
                            />
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT_CLASSES[incident.status]}`}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-zinc-900 dark:text-zinc-100">
                              {incident.title}
                            </span>
                            <div className="flex shrink-0 items-center gap-2">
                              <time
                                dateTime={incident.createdAt}
                                className="hidden text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400 sm:inline"
                              >
                                {new Date(incident.createdAt).toLocaleDateString('es-ES', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </time>
                              {incident.priority && <span className={PRIORITY_BADGE_CLASSES[incident.priority]}>Prioridad {PRIORITY_LABELS[incident.priority]}</span>}
                              <span className={NEUTRAL_BADGE_CLASS}>
                                {STATUS_LABELS[incident.status]}
                              </span>
                              <ChevronRight
                                className="h-3.5 w-3.5 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-700 dark:group-hover:text-zinc-200"
                                aria-hidden="true"
                              />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {!loading && !error && items.length === 0 && (
                  <p className="px-4 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                    {isActive ? 'No hay incidencias que coincidan con los filtros.' : 'No hay incidencias.'}
                  </p>
                )}

                {error && (
                  <div className="p-3">
                    <div className={ALERT_CLASSES.red}>
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p role="alert" className="font-medium">{error}</p>
                        <button type="button" onClick={retry} className="mt-1.5 font-semibold underline">
                          Reintentar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {((hasMore && !error) || (loading && items.length > 0)) && (
                <div className="flex shrink-0 items-center justify-between gap-2 border-t border-zinc-200/80 px-3 py-2 dark:border-zinc-800/80">
                  {loading && items.length > 0 && (
                    <p role="status" className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Cargando incidencias…
                    </p>
                  )}
                  {hasMore && !error && (
                    <button
                      type="button"
                      onClick={loadMore}
                      disabled={loading}
                      className={`${BTN_SECONDARY_CLASS} ml-auto h-8 px-3 text-xs`}
                    >
                      Cargar más
                    </button>
                  )}
                </div>
              )}
            </section> : (
              <section aria-label="Incidencias visibles en el mapa" className={`${PANEL_CLASS} flex min-w-0 flex-col overflow-hidden lg:h-full`}>
                <h2 className="border-b border-zinc-200/80 px-3 py-2 text-xs font-semibold dark:border-zinc-800/80">Incidencias visibles en el mapa</h2>
                {map.data?.mode === 'points' && !map.loading && !map.error && map.data.items.length > 0 ? (
                  <ul className="up-scroll-pane flex-1 divide-y divide-zinc-200/70 overflow-y-auto dark:divide-zinc-800/70">
                    {map.data.items.map((point) => (
                      <li key={point.id} className="px-3 py-2 text-sm">
                        {canReadIncidentDetail(user.role) ? (
                          <button type="button" onClick={() => onOpenIncident(point.id)} className="w-full text-left font-medium underline">{point.title}</button>
                        ) : <span className="font-medium">{point.title}</span>}
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">{STATUS_LABELS[point.status]}</p>
                      </li>
                    ))}
                  </ul>
                ) : <p className="p-3 text-xs text-zinc-600 dark:text-zinc-400">{map.loading ? 'Cargando mapa.' : map.error ? 'No se pudo consultar el mapa.' : 'Acerca el mapa para consultar las incidencias visibles.'}</p>}
              </section>
            )}
          </div>
        )}
      </main>
      {showLogoutModal && <LogoutModal onCancel={() => setShowLogoutModal(false)} onConfirm={onLogout} />}
    </div>
  );
}
