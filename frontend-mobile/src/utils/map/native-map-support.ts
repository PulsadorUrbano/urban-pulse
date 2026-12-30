import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

// En una compilación propia de Android, Google Maps cierra la app si falta su clave.
// Expo no expone esa clave a la app, así que `extra.hasAndroidMapsKey` de app.json
// indica si la compilación la incluye. Expo Go trae la suya; iOS y web no la usan.
export function isNativeMapSupported(): boolean {
  return (
    Platform.OS !== 'android' ||
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.expoConfig?.extra?.hasAndroidMapsKey === true
  );
}
