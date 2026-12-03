import { useState } from 'react';

import { AppHeader } from './components/app-header';
import { IncidentAssignmentDemo } from './components/incident-assignment-demo';
import { IncidentListView } from './components/incident-list-view';
import { IncidentValidationView } from './components/incident-validation-view';
import { LoginView } from './components/login-view';
import { PANEL_CLASS } from './constants/incident-styles';
import { useAuth } from './hooks/use-auth';
import { useTheme } from './hooks/use-theme';
import { isAdministrativeRole } from './types/user';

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

  const handleBack = () => {
    setIncidentId(null);
    setShowAssignmentDemo(false);
  };

  const handleLogout = () => {
    auth.logout();
    handleBack();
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
      ) : (
        <>
          <IncidentListView
            key={`${user.source}:${user.id}`}
            active={!incidentId && !showAssignmentDemo}
            user={user}
            token={token}
            onOpenIncident={setIncidentId}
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
