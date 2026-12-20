import { useCallback, useEffect, useRef, useState } from 'react';

import { loadZenModePreference, saveZenModePreference } from '@/services/map-preferences.service';

export interface UseMapZenModeResult {
  isZenModeEnabled: boolean;
  toggleZenMode: () => void;
  setZenModeEnabled: (isEnabled: boolean) => void;
}

// Estado del modo zen del mapa, guardado entre aperturas de la app. Arranca en
// modo normal y, en cuanto se lee la preferencia guardada, la aplica.
export function useMapZenMode(): UseMapZenModeResult {
  const [isZenModeEnabled, setIsZenModeEnabled] = useState(false);
  // Si la usuaria cambia el modo antes de que termine la lectura, su elección manda.
  const hasUserChangedRef = useRef(false);

  useEffect(() => {
    let isCancelled = false;
    loadZenModePreference().then((storedValue) => {
      if (!isCancelled && !hasUserChangedRef.current) setIsZenModeEnabled(storedValue);
    });
    return () => {
      isCancelled = true;
    };
  }, []);

  const setZenModeEnabled = useCallback((isEnabled: boolean) => {
    hasUserChangedRef.current = true;
    setIsZenModeEnabled(isEnabled);
    void saveZenModePreference(isEnabled);
  }, []);

  const toggleZenMode = useCallback(() => {
    setZenModeEnabled(!isZenModeEnabled);
  }, [isZenModeEnabled, setZenModeEnabled]);

  return { isZenModeEnabled, toggleZenMode, setZenModeEnabled };
}
