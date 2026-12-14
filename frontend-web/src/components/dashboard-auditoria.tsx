import type { BackendUser } from '../types/user';
import { AppHeader } from './app-header';

export interface DashboardAuditoriaProps {
  user: BackendUser;
  token: string;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  onLogout: () => void;
  onBack: () => void;
  onSessionExpired: () => void;
}
export function DashboardAuditoria({ user, isDarkMode, onToggleTheme, onLogout, onBack }: DashboardAuditoriaProps) {
  return <>
    <AppHeader user={user} isDarkMode={isDarkMode} onToggleTheme={onToggleTheme} onRequestLogout={onLogout}
      extraActions={user.role === 'admin' && <button type="button" onClick={onBack}>Incidencias</button>} />
    <main className="mx-auto max-w-[1440px] px-4 py-5"><h1 className="text-xl font-bold">Auditoría</h1></main>
  </>;
}
