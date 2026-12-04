import { useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle, CheckCircle, CheckCircle2, Code2, Database, HardDrive,
  Key, LogOut, RefreshCw, Server, ShieldCheck, SlidersHorizontal, X,
} from 'lucide-react';

import {
  ALERT_CLASSES,
  BADGE_BASE_CLASS,
  BTN_PRIMARY_CLASS,
  FLOATING_PANEL_CLASS,
  NEUTRAL_BADGE_CLASS,
  PANEL_CLASS,
} from '../constants/incident-styles';
import type { useAuth } from '../hooks/use-auth';
import { useDialogDismiss } from '../hooks/use-dialog-dismiss';
import { decodeToken } from '../services/token.service';

interface TechnicalConsoleProps {
  auth: ReturnType<typeof useAuth>;
  onClose: () => void;
}

type ConsoleTab = 'jwt' | 'session' | 'nest';

const TABS: readonly { id: ConsoleTab; label: string; icon: typeof Key }[] = [
  { id: 'jwt', label: 'Token JWT y validación', icon: Key },
  { id: 'session', label: 'Sesión en el navegador', icon: HardDrive },
  { id: 'nest', label: 'Arquitectura NestJS + DB', icon: Server },
];

const CARD = 'up-surface-l1 rounded-lg border border-zinc-200/90 bg-zinc-50 p-3.5 dark:border-zinc-800 dark:bg-zinc-950';
const EMERALD_BADGE = `${BADGE_BASE_CLASS} border-zinc-200/90 border-l-2 border-l-emerald-700 bg-zinc-50 text-zinc-800 dark:border-zinc-700/80 dark:border-l-emerald-500 dark:bg-zinc-900 dark:text-zinc-200`;
const AMBER_BADGE = `${BADGE_BASE_CLASS} border-zinc-200/90 border-l-2 border-l-amber-600 bg-zinc-50 text-zinc-800 dark:border-zinc-700/80 dark:border-l-amber-500 dark:bg-zinc-900 dark:text-zinc-200`;
const RED_BADGE = `${BADGE_BASE_CLASS} border-zinc-200/90 border-l-2 border-l-red-700 bg-zinc-50 text-zinc-800 dark:border-zinc-700/80 dark:border-l-red-500 dark:bg-zinc-900 dark:text-zinc-200`;
const CODE_CHIP = 'rounded bg-zinc-200 px-1 font-mono text-[11px] dark:bg-zinc-800';
const NEST_SNIPPET = `@Post('login') @HttpCode(200)
login(@Body(new LoginPipe()) input: LoginDto)
// { usernameOrEmail, password } -> { accessToken }

@Get('me') @UseGuards(JwtAuthGuard)
me(@CurrentUser() user: TokenPayload)
// -> { userId, username, email, role, phone }`;

function PanelCard({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <div className={CARD}>
      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
        {icon}
        <span>{title}</span>
      </h4>
      {children}
    </div>
  );
}

// Consola de demostración: inspección del token, sesión del navegador y endpoints.
export function TechnicalConsole({ auth, onClose }: TechnicalConsoleProps) {
  const { token, session, isAuthenticated, validatingToken, validationResult, logout, validateTokenWithBackend } = auth;
  const [techTab, setTechTab] = useState<ConsoleTab>('jwt');
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useDialogDismiss(true, onClose, {
    containerRef: dialogRef,
    initialFocusRef: closeButtonRef,
  });

  const isBackendToken = token?.source === 'backend';
  const accessToken = token?.accessToken ?? null;
  const parsedToken = accessToken ? decodeToken(accessToken) : null;
  const sessionInfo = session?.session ?? null;
  const tokenParts = accessToken ? accessToken.split('.') : [];
  const storageRows: readonly [string, string][] = [
    ['Clave', 'urban_pulse_session_meta'],
    ['Dónde', sessionInfo?.storage ?? '—'],
    ['Caduca', sessionInfo?.expiresAt ? new Date(sessionInfo.expiresAt).toLocaleString('es-ES') : '—'],
    ['Envío', 'Authorization: Bearer'],
  ];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="technical-console-title"
      tabIndex={-1}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      className="up-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className={`${FLOATING_PANEL_CLASS} up-modal-panel flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden`}>
        <div className="flex items-center justify-between border-b border-zinc-200/90 bg-zinc-50 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="technical-console-title" className="flex flex-wrap items-center gap-2 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                <span>Consola de inspección técnica</span>
                <span className={`${NEUTRAL_BADGE_CLASS} font-mono`}>
                  Presentación
                </span>
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Inspección del token, validación contra NestJS y almacenamiento de la sesión
              </p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar consola"
            title="Cerrar consola"
            className="up-pressable inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto border-b border-zinc-200/90 bg-zinc-50 px-5 pt-2 dark:border-zinc-800 dark:bg-zinc-950">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTechTab(id)}
              className={`up-pressable flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2.5 pt-1 text-xs font-medium ${
                techTab === id
                  ? 'border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100'
                  : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="up-scroll-pane max-h-[60vh] space-y-4 overflow-y-auto bg-white p-5 dark:bg-zinc-900">
          {techTab === 'jwt' && (
            <div className="space-y-4">
              <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                  {isBackendToken ? 'Token JWT emitido por el backend' : 'Token simulado (no es un JWT firmado)'}
                </h3>
                <span className={isBackendToken ? EMERALD_BADGE : AMBER_BADGE}>
                  {isBackendToken ? 'Origen: Backend NestJS (Real)' : 'Origen: Datos simulados (mock)'}
                </span>
              </div>

              {accessToken ? (
                <>
                  <div className="break-all rounded-md border border-zinc-800 bg-zinc-900 p-3 font-mono text-xs leading-relaxed dark:bg-zinc-950">
                    <span className="font-semibold text-red-400">{tokenParts[0]}</span>
                    <span className="text-zinc-400">.</span>
                    <span className="font-semibold text-amber-400">{tokenParts[1]}</span>
                    <span className="text-zinc-400">.</span>
                    <span className="font-semibold text-emerald-400">{tokenParts[2]}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-red-700 dark:bg-red-500" />
                      {isBackendToken ? 'Cabecera (algoritmo)' : 'Prefijo simulado'}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-500" />Payload (claims y rol)
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-700 dark:bg-emerald-500" />
                      {isBackendToken ? 'Firma HMAC-SHA256 del backend' : 'Sin firma'}
                    </span>
                  </div>

                  <div className={`${PANEL_CLASS} flex flex-col items-start justify-between gap-3 bg-zinc-50 p-3.5 dark:bg-zinc-950 sm:flex-row sm:items-center`}>
                    <div>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                        <span>Validar token contra GET /auth/me</span>
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        Envía el token en la cabecera Authorization: Bearer al JwtAuthGuard de NestJS.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void validateTokenWithBackend()}
                      disabled={validatingToken}
                      className={`${BTN_PRIMARY_CLASS} h-8 shrink-0 px-3 text-xs`}
                    >
                      {validatingToken ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>{validatingToken ? 'Validando…' : 'Verificar en NestJS'}</span>
                    </button>
                  </div>

                  {validationResult && (
                    <div role="status" className={validationResult.valid ? ALERT_CLASSES.emerald : ALERT_CLASSES.amber}>
                      {validationResult.valid
                        ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                        : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />}
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {validationResult.valid ? 'Token validado correctamente por NestJS (200 OK)' : 'Aviso de validación de token'}
                        </p>
                        <p className="mt-0.5 break-all font-mono text-[11px]">
                          {validationResult.valid ? `Claims: ${JSON.stringify(validationResult.claims)}` : validationResult.error}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <PanelCard title="Claims decodificados" icon={<Code2 className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />}>
                      <pre className="overflow-x-auto rounded-md border border-zinc-200/90 bg-white p-2.5 font-mono text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                        {JSON.stringify(parsedToken?.payload, null, 2)}
                      </pre>
                    </PanelCard>
                    <PanelCard title="Detalles de la integración" icon={<ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />}>
                      <div className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                        <p><strong className="text-zinc-900 dark:text-zinc-100">Token único:</strong> {isBackendToken ? 'JWT emitido por POST /auth/login.' : 'Token generado en el navegador sin backend.'}</p>
                        <p className="font-mono text-[11px]"><strong className="font-sans text-xs text-zinc-900 dark:text-zinc-100">User ID:</strong> {parsedToken?.payload?.userId || parsedToken?.payload?.sub}</p>
                        <p><strong className="text-zinc-900 dark:text-zinc-100">Rol:</strong> {parsedToken?.payload?.role}</p>
                        <p className="tabular-nums"><strong className="text-zinc-900 dark:text-zinc-100">Expiración:</strong> {parsedToken?.payload?.exp ? new Date(parsedToken.payload.exp * 1000).toLocaleString('es-ES') : 'No disponible'}</p>
                      </div>
                    </PanelCard>
                  </div>
                </>
              ) : (
                <p className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  Inicia sesión en el formulario principal para inspeccionar el token generado.
                </p>
              )}
            </div>
          )}

          {techTab === 'session' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">Sesión guardada en el navegador</h3>
                <span className={isAuthenticated ? EMERALD_BADGE : RED_BADGE}>{isAuthenticated ? 'Sesión activa' : 'Sin sesión'}</span>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <PanelCard title="Almacenamiento" icon={<HardDrive className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />}>
                  <dl className="space-y-1.5 font-mono text-xs">
                    {storageRows.map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-2 border-b border-zinc-200/80 py-1 dark:border-zinc-800">
                        <dt className="text-zinc-500 dark:text-zinc-400">{label}:</dt>
                        <dd className="text-right font-medium tabular-nums text-zinc-900 dark:text-zinc-100">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </PanelCard>
                <PanelCard title="Ciclo de la sesión">
                  <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <p><strong className="text-zinc-900 dark:text-zinc-100">Apertura:</strong> el token se guarda en <code className={CODE_CHIP}>localStorage</code> o <code className={CODE_CHIP}>sessionStorage</code> y se envía como <code className={CODE_CHIP}>Authorization</code>.</p>
                    <p><strong className="text-zinc-900 dark:text-zinc-100">Cierre:</strong> al salir se elimina y al recargar se revalida con <code className={CODE_CHIP}>GET /auth/me</code>.</p>
                    {isAuthenticated && (
                      <button type="button" onClick={logout} className={`${BTN_PRIMARY_CLASS} mt-2 h-8 w-full px-3 text-xs`}>
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" /><span>Cerrar sesión ahora</span>
                      </button>
                    )}
                  </div>
                </PanelCard>
              </div>
            </div>
          )}

          {techTab === 'nest' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <PanelCard title="Endpoints en NestJS (AuthController.ts)" icon={<Server className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />}>
                <pre className="overflow-x-auto rounded-md border border-zinc-200/90 bg-white p-2.5 font-mono text-[11px] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">{NEST_SNIPPET}</pre>
              </PanelCard>
              <PanelCard title="Usuario inicial y roles PostgreSQL" icon={<Database className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />}>
                <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-400">
                  {import.meta.env.DEV && <p className="font-mono text-[11px]">dev-seed: admin / role: admin (3f9c1b2a-5d4e-4f6a-8b7c-9d0e1f2a3b4c)</p>}
                  <div className="space-y-1 rounded-md border border-zinc-200/90 bg-white p-2.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900">
                    <p><strong className="text-zinc-900 dark:text-zinc-100">Origen:</strong> {!isAuthenticated ? 'sin sesión' : isBackendToken ? 'backend' : 'datos simulados (sin conexión)'}.</p>
                    <p>Las peticiones van a <code className="font-mono">VITE_BACKEND_URL</code> (por defecto <code className="font-mono">/api</code>). Las incidencias siempre se consultan contra el backend.</p>
                  </div>
                </div>
              </PanelCard>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-zinc-200/90 bg-zinc-50 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-950">
          <button type="button" onClick={onClose} className={`${BTN_PRIMARY_CLASS} h-8 px-4 text-xs`}>
            Cerrar consola
          </button>
        </div>
      </div>
    </div>
  );
}
