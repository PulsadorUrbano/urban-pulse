import { useEffect, useState } from 'react';

import { AppHeader } from './components/app-header';
import { IncidentAssignmentDemo } from './components/incident-assignment-demo';
import { IncidentListView } from './components/incident-list-view';
import { IncidentValidationView } from './components/incident-validation-view';
import { LoginView } from './components/login-view';
import { DashboardAuditoria } from './components/dashboard-auditoria';
import { PANEL_CLASS } from './constants/incident-styles';
import { useAuth } from './hooks/use-auth';
import { useTheme } from './hooks/use-theme';
import { isAdministrativeRole, puedeConsultarAuditoria } from './types/user';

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
  const [vistaAuditoria, setVistaAuditoria] = useState(() =>
    new URLSearchParams(window.location.search).get('vista') === 'auditoria');
  useEffect(() => {
    const leerVista = () => {
      setVistaAuditoria(new URLSearchParams(window.location.search).get('vista') === 'auditoria');
      setIncidentId(readIncidentIdFromUrl());
    };
    window.addEventListener('popstate', leerVista);
    return () => window.removeEventListener('popstate', leerVista);
  }, []);
  const navegarAuditoria = (abrir: boolean) => {
    const parametros = new URLSearchParams(window.location.search);
    if (abrir) parametros.set('vista', 'auditoria');
    else parametros.delete('vista');
    parametros.delete('incidencia');
    window.history.pushState(null, '', `${window.location.pathname}${parametros.size ? `?${parametros}` : ''}`);
    setVistaAuditoria(abrir);
    setIncidentId(null);
  };

  const handleBack = () => {
    setIncidentId(null);
    setShowAssignmentDemo(false);
  };

  const handleLogout = () => {
    auth.logout();
    handleBack();
    setHasEnteredDemo(false);
    setVistaAuditoria(new URLSearchParams(window.location.search).get('vista') === 'auditoria');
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

  const user = auth.user;
  const token = user?.source === 'backend' ? auth.token?.accessToken ?? null : null;
  const viewProps = { isDarkMode, onToggleTheme: toggleTheme, onLogout: handleLogout };

  return (
    <div className="min-h-screen bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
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
      ) : vistaAuditoria || user.role === 'auditor' ? (
        user.source === 'backend' && token && puedeConsultarAuditoria(user.role) ? (
          <DashboardAuditoria key={`${user.id}:${user.role}:${token}`} user={user} token={token}
            onBack={() => navegarAuditoria(false)} onSessionExpired={() => {
              handleLogout();
              setLogoutNotification('Tu sesión ha caducado o ya no está activa. Inicia sesión de nuevo.');
            }} {...viewProps} />
        ) : (
          <>
            <AppHeader user={user} isDarkMode={isDarkMode} onToggleTheme={toggleTheme} onRequestLogout={handleLogout} />
            <main className="mx-auto max-w-3xl p-5"><p role="alert">No tienes acceso a auditoría con esta sesión.</p>
              <button type="button" onClick={() => navegarAuditoria(false)} className="mt-3 underline">Volver al panel</button>
            </main>
          </>
        )
      ) : (
        <>
          <IncidentListView
            key={`${user.source}:${user.id}`}
            active={!incidentId && !showAssignmentDemo}
            user={user}
            token={token}
            onOpenIncident={setIncidentId}
            onOpenAudit={user.source === 'backend' && puedeConsultarAuditoria(user.role) ? () => navegarAuditoria(true) : undefined}
            onOpenAssignmentDemo={
              import.meta.env.DEV && isAdministrativeRole(user.role) ? () => setShowAssignmentDemo(true) : undefined
            }
            {...viewProps}
          />
          {(incidentId || showAssignmentDemo) && (
            import.meta.env.DEV && showAssignmentDemo ? (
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
                key={incidentId}
                incidentId={incidentId}
                user={user}
                token={token}
                onBack={handleBack}
                {...viewProps}
              />
            )
          )}
        </>
      )}
    </div>
  );
}

export default App;
