import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, RefreshCw, User as UserIcon } from 'lucide-react';

import { BTN_PRIMARY_CLASS } from '../constants/incident-styles';

interface LoginFormProps {
  usernameOrEmail: string;
  password: string;
  loading: boolean;
  onUsernameOrEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: (rememberMe: boolean) => void;
}

const INPUT_CLASS =
  'h-9 w-full rounded-md border border-zinc-300/80 bg-white text-sm text-zinc-900 placeholder-zinc-400 ' +
  'transition-colors focus:border-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 ' +
  'dark:border-zinc-700/80 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500 dark:focus:border-zinc-300 dark:focus:ring-zinc-100/15';

export function LoginForm({
  usernameOrEmail,
  password,
  loading,
  onUsernameOrEmailChange,
  onPasswordChange,
  onSubmit,
}: LoginFormProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(rememberMe);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
      <div>
        <label
          htmlFor="login-username"
          className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
        >
          Usuario o correo corporativo
        </label>
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-zinc-400">
            <UserIcon className="h-4 w-4" aria-hidden="true" />
          </div>
          <input
            id="login-username"
            type="text"
            required
            autoComplete="username"
            value={usernameOrEmail}
            onChange={(event) => onUsernameOrEmailChange(event.target.value)}
            placeholder="ej. admin o usuario@malaga.es"
            className={`${INPUT_CLASS} pl-9 pr-3`}
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="login-password"
          className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
        >
          Contraseña
        </label>
        <div className="relative">
          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-zinc-400">
            <Lock className="h-4 w-4" aria-hidden="true" />
          </div>
          <input
            id="login-password"
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => onPasswordChange(event.target.value)}
            placeholder="••••••••••••"
            className={`${INPUT_CLASS} pl-9 pr-10`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            aria-pressed={showPassword}
            title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            className="up-pressable absolute inset-y-0 right-0 flex items-center px-3 text-zinc-400 hover:text-zinc-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-zinc-900 dark:hover:text-zinc-200 dark:focus-visible:outline-zinc-100"
          >
            {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="pt-0.5">
        <label className="inline-flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
            className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 focus:ring-zinc-900 dark:border-zinc-700 dark:accent-zinc-100 dark:focus:ring-zinc-100"
          />
          <span className="text-xs text-zinc-600 dark:text-zinc-400">Mantener sesión iniciada</span>
        </label>
      </div>

      <div className="pt-1">
        <button
          type="submit"
          disabled={loading}
          className={`${BTN_PRIMARY_CLASS} h-9 w-full px-4 text-sm`}
        >
          {loading ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Validando credenciales…</span>
            </>
          ) : (
            <span>Iniciar sesión</span>
          )}
        </button>
      </div>
    </form>
  );
}
