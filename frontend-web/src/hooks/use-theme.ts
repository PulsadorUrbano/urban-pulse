import { useCallback, useEffect, useState } from 'react';

export const THEME_STORAGE_KEY = 'urban_pulse_theme';

function readInitialTheme(): boolean {
  if (typeof window === 'undefined') return false;

  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark') return true;
    if (stored === 'light') return false;
  } catch {
    // Sin acceso a localStorage; se consulta la preferencia del sistema.
  }

  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    return false;
  }
}

// Tema claro u oscuro de toda la app con persistencia local y preferencia del sistema.
export function useTheme() {
  const [isDarkMode, setIsDarkMode] = useState<boolean>(readInitialTheme);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', isDarkMode);
      document.documentElement.style.colorScheme = isDarkMode ? 'dark' : 'light';
    }

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, isDarkMode ? 'dark' : 'light');
      } catch {
        // Ignorar errores de cuota o modo privado al persistir el tema.
      }
    }
  }, [isDarkMode]);

  const toggleTheme = useCallback(() => setIsDarkMode((current) => !current), []);

  return { isDarkMode, toggleTheme };
}
