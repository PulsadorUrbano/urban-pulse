import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, LogOut, Moon, Sun } from 'lucide-react';

import { FLOATING_PANEL_CLASS, NEUTRAL_BADGE_CLASS } from '../constants/incident-styles';
import type { SessionUser } from '../types/user';
import { displayName } from '../utils/display-name';
import { BrandMark } from './brand-mark';

interface AppHeaderProps {
  user?: SessionUser | null;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onRequestLogout?: () => void;
  extraActions?: ReactNode;
  maxWidthClass?: string;
  onOpenAudit?: () => void;
  onOpenDuplicates?: () => void;
}

function initialsOf(name: string): string {
  return name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

export function AppHeader({
  user,
  isDarkMode,
  onToggleTheme,
  onRequestLogout,
  extraActions,
  maxWidthClass = 'max-w-[1440px]',
  onOpenAudit,
  onOpenDuplicates,
}: AppHeaderProps) {
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isUserMenuOpen || typeof document === 'undefined') return;

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && event.target instanceof Node && !menuRef.current.contains(event.target)) {
        setIsUserMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsUserMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isUserMenuOpen]);

  const userName = user ? displayName(user) : '';
  const userSubtitle = user
    ? user.source === 'mock'
      ? (user.departmentName ?? user.role)
      : user.role
    : '';
  const themeLabel = isDarkMode ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro';

  return (
    <header className="sticky top-0 z-30 h-12 shrink-0 border-b border-zinc-200/90 bg-white/95 backdrop-blur-sm dark:border-zinc-800 dark:bg-zinc-950/95">
      <div className={`mx-auto flex h-full ${maxWidthClass} items-center justify-between gap-3 px-4 sm:px-5`}>
        <div className="flex min-w-0 items-center gap-2.5">
          <BrandMark size="sm" />
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Pulsador Urbano
            </span>
            <span
              className="hidden h-3.5 w-px shrink-0 bg-zinc-200 dark:bg-zinc-800 sm:inline-block"
              aria-hidden="true"
            />
            <span className="hidden truncate text-xs font-medium text-zinc-500 dark:text-zinc-400 sm:inline">
              Ayuntamiento de Málaga
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {extraActions}
          {onOpenDuplicates && (
            <button type="button" onClick={onOpenDuplicates}
              className="rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-zinc-100 dark:text-blue-400 dark:hover:bg-zinc-800">
              Duplicadas
            </button>
          )}
          {onOpenAudit && (
            <button type="button" onClick={onOpenAudit}
              className="rounded-md px-2 py-1 text-xs font-medium text-blue-700 hover:bg-zinc-100 dark:text-blue-400 dark:hover:bg-zinc-800">
              Auditoría
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeLabel}
            title={themeLabel}
            className="up-pressable inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-300/80 bg-white text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:border-zinc-700/80 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-zinc-100"
          >
            {isDarkMode ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>

          {user && (
            <div ref={menuRef} className="relative border-l border-zinc-200/90 pl-2 dark:border-zinc-800">
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setIsUserMenuOpen((open) => !open)}
                aria-expanded={isUserMenuOpen}
                aria-haspopup="menu"
                aria-label="Menú de perfil institucional"
                title="Menú de perfil institucional"
                className="up-pressable flex h-8 items-center gap-2 rounded-md px-1.5 text-left hover:bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 dark:hover:bg-zinc-800 dark:focus-visible:outline-zinc-100"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-zinc-900 text-[11px] font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900">
                  {initialsOf(userName)}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block text-xs font-semibold leading-none text-zinc-900 dark:text-zinc-100">
                    {userName}
                  </span>
                  <span className="mt-0.5 block text-[11px] font-medium capitalize leading-none text-zinc-500 dark:text-zinc-400">
                    {userSubtitle}
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-150 ease-out-quint ${isUserMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {isUserMenuOpen && (
                <div
                  role="menu"
                  className={`${FLOATING_PANEL_CLASS} up-popover absolute right-0 z-50 mt-1.5 w-64 py-1.5`}
                >
                  <div className="border-b border-zinc-100 px-3.5 py-2.5 dark:border-zinc-800">
                    <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">{userName}</p>
                    <p className="truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">{user.email}</p>
                    <div className={`${NEUTRAL_BADGE_CLASS} mt-2`}>
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          user.source === 'backend'
                            ? 'bg-emerald-700 dark:bg-emerald-500'
                            : 'bg-amber-600 dark:bg-amber-500'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{user.source === 'backend' ? 'Sesión del backend' : 'Sesión simulada (sin conexión)'}</span>
                    </div>
                  </div>

                  <div className="px-3.5 py-2 text-xs text-zinc-500 dark:text-zinc-400">
                    Rol: <span className="font-medium capitalize text-zinc-900 dark:text-zinc-100">{user.role}</span>
                  </div>

                  {onRequestLogout && (
                    <div className="border-t border-zinc-100 pt-1 dark:border-zinc-800">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          // Devuelve el foco al disparador persistente antes de desmontar el menú y abrir el diálogo.
                          menuButtonRef.current?.focus();
                          setIsUserMenuOpen(false);
                          onRequestLogout();
                        }}
                        className="up-pressable flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-red-700 hover:bg-zinc-100 dark:text-red-400 dark:hover:bg-zinc-800/80"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cerrar sesión municipal</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
