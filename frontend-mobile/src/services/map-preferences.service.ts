import * as SecureStore from 'expo-secure-store';

const ZEN_MODE_STORAGE_KEY = 'urbanpulse.map.zenMode';
const ENABLED_VALUE = 'true';
const DISABLED_VALUE = 'false';

// Lee si el modo zen del mapa estaba activado. Ante cualquier fallo del
// almacén o un valor desconocido devuelve false (modo normal) sin lanzar.
export async function loadZenModePreference(): Promise<boolean> {
  try {
    const storedValue = await SecureStore.getItemAsync(ZEN_MODE_STORAGE_KEY);
    return storedValue === ENABLED_VALUE;
  } catch {
    return false;
  }
}

// Guarda la preferencia del modo zen. Un fallo al guardar no debe romper el
// mapa: el modo sigue cambiado en memoria y solo se pierde al reabrir la app.
export async function saveZenModePreference(isZenModeEnabled: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(
      ZEN_MODE_STORAGE_KEY,
      isZenModeEnabled ? ENABLED_VALUE : DISABLED_VALUE,
    );
  } catch {
    // Sin persistencia no hay nada más que hacer: se ignora a propósito.
  }
}
