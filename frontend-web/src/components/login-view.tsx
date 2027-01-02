import { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, LogOut, SlidersHorizontal, X } from 'lucide-react';

import {
  ALERT_CLASSES,
  BTN_PRIMARY_CLASS,
  BTN_SECONDARY_CLASS,
  NEUTRAL_BADGE_CLASS,
} from '../constants/incident-styles';
import type { useAuth } from '../hooks/use-auth';
import { OFFLINE_FALLBACK_NOTICE } from '../services/auth.service';
import type { MockUser } from '../types/user';
import { displayName } from '../utils/display-name';
import { AppHeader } from './app-header';
import { BrandMark } from './brand-mark';
import { DemoAccounts } from './demo-accounts';
import { LoginForm } from './login-form';
import { TechnicalConsole } from './technical-console';

interface LoginViewProps {
  auth: ReturnType<typeof useAuth>;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onSuccessNavigate?: () => void;
  logoutNotification?: string | null;
  onClearLogoutNotification?: () => void;
}

export function LoginView({
  auth,
  isDarkMode,
  onToggleTheme,
  onSuccessNavigate,
  logoutNotification,
  onClearLogoutNotification,
}: LoginViewProps) {
  const { user, token, isAuthenticated, loading, error, notice, login, logout, resetError } = auth;

  // El formulario y las cuentas de prueba comparten las credenciales.
  const [usernameOrEmail, setUsernameOrEmail] = useState(import.meta.env.DEV ? 'admin' : '');
  const [password, setPassword] = useState(import.meta.env.DEV ? 'admin' : '');
  const [showTechModal, setShowTechModal] = useState(false);

  const handleSubmit = async (rememberMe: boolean) => {
    if (!usernameOrEmail.trim() || !password.trim()) return;

    const result = await login({ usernameOrEmail, password, rememberMe });

    // Si hubo aviso (backend sin conexión), se queda en esta pantalla para que se lea.
    if (result.ok && !result.notice && onSuccessNavigate) {
      onSuccessNavigate();
    }
  };

  const handleSelectDemoUser = (demoUser: MockUser) => {
    setUsernameOrEmail(demoUser.username);
    setPassword(demoUser.password);
    resetError();
  };

  const isBackendToken = token?.source === 'backend';
  const visibleNotice = notice ?? (isAuthenticated && token?.source === 'mock' ? OFFLINE_FALLBACK_NOTICE : null);

  return (
    <div className="flex min-h-screen w-full flex-col justify-between bg-zinc-50 font-sans text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <AppHeader
        isDarkMode={isDarkMode}
        onToggleTheme={onToggleTheme}
        extraActions={import.meta.env.DEV ? (
          <button
            type="button"
            onClick={() => setShowTechModal(true)}
            title="Abrir consola de inspección técnica"
            className={`${BTN_SECONDARY_CLASS} h-8 px-2.5 text-xs`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
            <span className="hidden sm:inline">Inspección técnica</span>
          </button>
        ) : undefined}
      />

      <main className="my-auto flex flex-1 items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[400px]">
          <div className="up-surface-l2 rounded-lg border border-zinc-200/90 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900 sm:p-7">
            <div className="mb-5 flex flex-col items-center text-center">
              <div className="mb-3">
                <BrandMark size="lg" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-zinc-900 [text-wrap:balance] dark:text-zinc-100">
                Iniciar sesión
              </h1>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Acceso corporativo para personal autorizado
              </p>
              <span
                className={`${NEUTRAL_BADGE_CLASS} mt-2.5`}
                title="La URL del backend se configura con VITE_BACKEND_URL"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isBackendToken || !isAuthenticated
                      ? 'bg-emerald-700 dark:bg-emerald-500'
                      : 'bg-amber-600 dark:bg-amber-500'
                  }`}
                  aria-hidden="true"
                />
                {!isAuthenticated ? 'Backend real' : isBackendToken ? 'Conectado al backend' : 'Datos simulados (sin conexión)'}
              </span>
            </div>

            {logoutNotification && (
              <div role="status" className={`${ALERT_CLASSES.emerald} mb-4`}>
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Sesión finalizada de forma segura</p>
                  <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">{logoutNotification}</p>
                </div>
                {onClearLogoutNotification && (
                  <button
                    type="button"
                    onClick={onClearLogoutNotification}
                    aria-label="Cerrar aviso"
                    className="up-pressable rounded p-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {error && (
              <div role="alert" className={`${ALERT_CLASSES.red} mb-4`}>
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700 dark:text-red-400" aria-hidden="true" />
                <p className="font-medium">{error}</p>
              </div>
            )}

            {visibleNotice && (
              <div role="status" className={`${ALERT_CLASSES.amber} mb-4`}>
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <p className="font-medium">{visibleNotice}</p>
              </div>
            )}

            {isAuthenticated && user ? (
              <div className="space-y-2.5">
                <div className="rounded-md border border-zinc-200/90 border-l-[3px] border-l-emerald-700 bg-zinc-50/70 p-4 text-center dark:border-zinc-800 dark:border-l-emerald-500 dark:bg-zinc-950/60">
                  <div className="mx-auto mb-2 flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                  </div>
                  <h2 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    Sesión iniciada
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    Conectado como <strong className="text-zinc-900 dark:text-zinc-100">{displayName(user)}</strong>
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                    <span className={NEUTRAL_BADGE_CLASS}>
                      {(user.source === 'mock' ? user.departmentName : undefined) ?? `Rol: ${user.role}`}
                    </span>
                    <span className={NEUTRAL_BADGE_CLASS}>
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isBackendToken ? 'bg-emerald-700 dark:bg-emerald-500' : 'bg-amber-600 dark:bg-amber-500'
                        }`}
                        aria-hidden="true"
                      />
                      {isBackendToken ? 'JWT del backend' : 'Token simulado'}
                    </span>
                  </div>
                </div>

                {onSuccessNavigate && (
                  <button
                    type="button"
                    onClick={onSuccessNavigate}
                    className={`${BTN_PRIMARY_CLASS} h-9 w-full px-4 text-sm`}
                  >
                    <span>Acceder al panel de incidencias</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={logout}
                  className={`${BTN_SECONDARY_CLASS} h-9 w-full px-4 text-xs`}
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            ) : (
              <LoginForm
                usernameOrEmail={usernameOrEmail}
                password={password}
                loading={loading}
                onUsernameOrEmailChange={setUsernameOrEmail}
                onPasswordChange={setPassword}
                onSubmit={(rememberMe) => void handleSubmit(rememberMe)}
              />
            )}

            {import.meta.env.DEV && <DemoAccounts onSelect={handleSelectDemoUser} />}
          </div>
        </div>
      </main>

      <footer className="flex min-h-11 shrink-0 items-center justify-center border-t border-zinc-200/90 px-4 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
        <span>© 2026 Ayuntamiento de Málaga · Pulsador Urbano</span>
      </footer>

      {import.meta.env.DEV && showTechModal && <TechnicalConsole auth={auth} onClose={() => setShowTechModal(false)} />}
    </div>
  );
}
