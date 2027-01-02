import { Suspense, useEffect, useState } from 'react';

import { AppHeader } from './components/app-header';
import { IncidentAssignmentDemo } from './components/incident-assignment-demo';
import { IncidentValidationView } from './components/incident-validation-view';
import { LoginView } from './components/login-view';
import { DashboardAuditoria, DuplicatesView, IncidentListView } from './components/lazy-views';
import { PANEL_CLASS } from './constants/incident-styles';
import { useAuth } from './hooks/use-auth';
import { useTheme } from './hooks/use-theme';
import { canReadIncidentDetail, isAdministrativeRole, puedeConsultarAuditoria } from './types/user';

type PanelView = 'auditoria' | 'duplicadas' | null;

function readViewFromUrl(): PanelView {
  const view = new URLSearchParams(window.location.search).get('vista');
  return view === 'auditoria' || view === 'duplicadas' ? view : null;
}

function readIncidentIdFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('incidencia')?.trim() || null;
}

function App() {
  const auth = useAuth();
  const { isDarkMode, toggleTheme } = useTheme();
  const [logoutNotification, setLogoutNotification] = useState<string | null>(null);
  const [incidentId, setIncidentId] = useState<string | null>(readIncidentIdFromUrl);
  const [showAssignmentDemo, setShowAssignmentDemo] = useState(false);
  const [hasEnteredDemo, setHasEnteredDemo] = useState(auth.user?.source === 'mock');
  const [view, setView] = useState<PanelView>(readViewFromUrl);
  useEffect(() => {
    const leerVista = () => {
      setView(readViewFromUrl());
      setIncidentId(readIncidentIdFromUrl());
      setShowAssignmentDemo(false);
    };
    window.addEventListener('popstate', leerVista);
    return () => window.removeEventListener('popstate', leerVista);
  }, []);
  const navigate = (id: string | null, nextView: PanelView, replace = false) => {
    const parametros = new URLSearchParams(window.location.search);
    if (nextView) parametros.set('vista', nextView);
    else parametros.delete('vista');
    if (id && !nextView) parametros.set('incidencia', id);
    else parametros.delete('incidencia');
    const url = `${window.location.pathname}${parametros.size ? `?${parametros}` : ''}${window.location.hash}`;
    if (replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
    setView(nextView);
    setIncidentId(nextView ? null : id);
    setShowAssignmentDemo(false);
  };

  const handleBack = () => navigate(null, null);

  const handleLogout = () => {
    auth.logout();
    navigate(null, null, true);
    setHasEnteredDemo(false);
    setLogoutNotification('Sesión cerrada y token eliminado del navegador.');
  };

  if (auth.isRestoringSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 dark:bg-zinc-950">
        <div className={`${PANEL_CLASS} flex items-center gap-2.5 px-4 py-3`}>
          <div
            role="status"
            aria-label="Restaurando sesión"
            className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-zinc-100"
          />
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Restaurando sesión…</span>
        </div>
      </div>
    );
  }

  if (auth.restoreBlocked && auth.user?.source === 'backend') {
    return <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-3 p-5 text-zinc-900 dark:text-zinc-100">
      <h1 className="text-xl font-semibold">No se pudo comprobar tu sesión</h1>
      <p role="status">El servidor no responde. Tu sesión guardada no se ha eliminado; vuelve a comprobarla antes de acceder al panel.</p>
      <div className="flex gap-3"><button type="button" className="underline" onClick={auth.retryRestore}>Reintentar</button>
        <button type="button" className="underline" onClick={handleLogout}>Cerrar sesión</button></div>
    </main>;
  }
  const user = auth.user;
  const token = user?.source === 'backend' ? auth.token?.accessToken ?? null : null;
  const selectedIncidentId = user && canReadIncidentDetail(user.role) ? incidentId : null;
  const assignmentDemoOpen = import.meta.env.DEV && showAssignmentDemo && user?.source === 'mock' && isAdministrativeRole(user.role);
  const viewProps = { isDarkMode, onToggleTheme: toggleTheme, onLogout: handleLogout };

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Suspense fallback={<p role="status" className="p-5 text-sm text-zinc-600 dark:text-zinc-400">Cargando panel.</p>}>
      {!user || (user.source === 'mock' && !hasEnteredDemo) ? (
        <LoginView
          auth={auth}
          isDarkMode={isDarkMode}
          onToggleTheme={toggleTheme}
          onSuccessNavigate={() => {
            setLogoutNotification(null);
            setHasEnteredDemo(auth.user?.source === 'mock');
          }}
          logoutNotification={logoutNotification}
          onClearLogoutNotification={() => setLogoutNotification(null)}
        />
      ) : view === 'auditoria' || user.role === 'auditor' ? (
        user.source === 'backend' && token && puedeConsultarAuditoria(user.role) ? (
          <DashboardAuditoria key={`${user.id}:${user.role}:${token}`} user={user} token={token}
            onBack={handleBack} onSessionExpired={() => {
              handleLogout();
              setLogoutNotification('Tu sesión ha caducado o ya no está activa. Inicia sesión de nuevo.');
            }} {...viewProps} />
        ) : (
          <>
            <AppHeader user={user} isDarkMode={isDarkMode} onToggleTheme={toggleTheme} onRequestLogout={handleLogout} />
            <main className="mx-auto max-w-3xl p-5"><p role="alert">No tienes acceso a auditoría con esta sesión.</p>
              <button type="button" onClick={handleBack} className="mt-3 underline">Volver al panel</button>
            </main>
          </>
        )
      ) : view === 'duplicadas' && token && isAdministrativeRole(user.role) ? (
        <DuplicatesView
          key={`${user.id}:${user.role}:${token}`}
          user={user}
          token={token}
          onBack={handleBack}
          onOpenIncident={(id) => navigate(id, null)}
          {...viewProps}
        />
      ) : (
        <>
          <IncidentListView
            key={`${user.source}:${user.id}:${user.role}:${token}`}
            active={!selectedIncidentId && !assignmentDemoOpen}
            user={user}
            token={token}
            onOpenIncident={(id) => { if (canReadIncidentDetail(user.role)) navigate(id, null); }}
            onOpenAudit={user.source === 'backend' && puedeConsultarAuditoria(user.role) ? () => navigate(null, 'auditoria') : undefined}
            onOpenDuplicates={token && isAdministrativeRole(user.role) ? () => navigate(null, 'duplicadas') : undefined}
            onOpenAssignmentDemo={
              import.meta.env.DEV && user.source === 'mock' && isAdministrativeRole(user.role) ? () => setShowAssignmentDemo(true) : undefined
            }
            {...viewProps}
          />
          {(selectedIncidentId || assignmentDemoOpen) && (
            assignmentDemoOpen ? (
              <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
                <AppHeader
                  user={user}
                  isDarkMode={isDarkMode}
                  onToggleTheme={toggleTheme}
                  onRequestLogout={handleLogout}
                />
                <IncidentAssignmentDemo onBack={handleBack} />
              </div>
            ) : (
              <IncidentValidationView
                key={`${user.source}:${user.id}:${user.role}:${token}:${selectedIncidentId}`}
                incidentId={selectedIncidentId}
                user={user}
                token={token}
                onBack={handleBack}
                onOpenIncident={(id) => navigate(id, null)}
                {...viewProps}
              />
            )
          )}
        </>
      )}
      </Suspense>
    </div>
  );
}

export default App;
