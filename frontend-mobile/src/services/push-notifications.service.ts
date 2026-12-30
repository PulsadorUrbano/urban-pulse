import Constants, { ExecutionEnvironment } from 'expo-constants';
import type { NotificationResponse } from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { BACKEND_API_URL } from '@/constants/config';
import type { AuthToken } from '@/types/token';

import { fetchWithTimeout } from './http';

const PUSH_TOKEN_ENDPOINT = `${BACKEND_API_URL}/devices/push-token`;
const PERMISSION_ASKED_STORAGE_KEY = 'urbanpulse.push.permission-asked';
// Debe coincidir con `defaultChannel` del plugin en app.json.
const NOTIFICATION_CHANNEL_ID = 'default';
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// Solo Android con una compilación propia: iOS y web quedan fuera de alcance y
// Expo Go no incluye las push remotas en Android.
function isPushSupported(): boolean {
  return (
    Platform.OS === 'android' &&
    Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
  );
}

// Carga diferida: importar la librería en Expo Go ya muestra avisos de error.
function loadNotifications(): typeof import('expo-notifications') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Jest no admite import() dinámico.
  return require('expo-notifications');
}

function warnInDevelopment(message: string, error: unknown): void {
  if (__DEV__) {
    console.warn(`[push-notifications.service] ${message}`, error);
  }
}

// Las altas y bajas se ejecutan en orden: así una baja lenta no borra el alta
// de quien vuelve a iniciar sesión justo después.
let lastOperation: Promise<void> = Promise.resolve();

function runInOrder(operation: () => Promise<void>, failureMessage: string): Promise<void> {
  lastOperation = lastOperation
    .then(operation)
    .catch((error: unknown) => warnInDevelopment(failureMessage, error));
  return lastOperation;
}

async function hasPermission(): Promise<boolean> {
  const { getPermissionsAsync } = loadNotifications();
  return (await getPermissionsAsync()).status === 'granted';
}

// Pregunta una sola vez por instalación. Se recuerda aquí porque Android 13+
// responde "denied" también cuando todavía no se ha preguntado nunca.
async function askPermissionOnce(): Promise<boolean> {
  if ((await SecureStore.getItemAsync(PERMISSION_ASKED_STORAGE_KEY)) != null) {
    return false;
  }

  const { requestPermissionsAsync } = loadNotifications();
  const { status } = await requestPermissionsAsync();
  await SecureStore.setItemAsync(PERMISSION_ASKED_STORAGE_KEY, 'true');
  return status === 'granted';
}

async function sendPushToken(method: 'PUT' | 'DELETE', authToken: AuthToken): Promise<void> {
  const { getExpoPushTokenAsync } = loadNotifications();
  const { data: pushToken } = await getExpoPushTokenAsync();

  const response = await fetchWithTimeout(PUSH_TOKEN_ENDPOINT, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken.accessToken}`,
    },
    body: JSON.stringify({ token: pushToken }),
  });

  if (!response.ok) {
    throw new Error(`El backend respondió ${response.status}.`);
  }
}

// Asocia este móvil al ciudadano de la sesión, pidiendo permiso si hace falta.
// Nunca lanza: sin push, el aviso llega igualmente por correo. Con una sesión
// del mock no hace nada, porque json-server no puede enviar avisos.
export async function registerPushDevice(authToken: AuthToken): Promise<void> {
  if (!isPushSupported() || authToken.source !== 'backend') {
    return;
  }

  await runInOrder(async () => {
    const { AndroidImportance, setNotificationChannelAsync } = loadNotifications();
    // Android 13+ no muestra la petición de permiso hasta que existe un canal.
    await setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
      name: 'Avisos de incidencias',
      importance: AndroidImportance.DEFAULT,
    });

    if ((await hasPermission()) || (await askPermissionOnce())) {
      await sendPushToken('PUT', authToken);
    }
  }, 'No se pudo registrar el móvil.');
}

// Deja de asociar este móvil al ciudadano que cierra sesión. Nunca lanza.
export async function unregisterPushDevice(authToken: AuthToken): Promise<void> {
  if (!isPushSupported() || authToken.source !== 'backend') {
    return;
  }

  await runInOrder(async () => {
    if (await hasPermission()) {
      await sendPushToken('DELETE', authToken);
    }
  }, 'No se pudo eliminar el móvil.');
}

// Avisa cuando se toca una notificación, también si fue la que abrió la app.
// El aviso debe llevar `data.incidentId`; cualquier otro contenido se ignora.
// Devuelve la función para dejar de escuchar.
export function subscribeToIncidentNotifications(
  onOpenIncident: (incidentId: string) => void,
): () => void {
  if (!isPushSupported()) {
    return () => {};
  }

  const notifications = loadNotifications();
  let lastHandledId: string | null = null;

  const handleResponse = (response: NotificationResponse | null) => {
    // El toque que abre la app puede llegar por las dos vías: se atiende una vez.
    if (response == null || response.notification.request.identifier === lastHandledId) {
      return;
    }
    lastHandledId = response.notification.request.identifier;
    notifications.clearLastNotificationResponse();

    const incidentId = response.notification.request.content.data?.incidentId;
    if (typeof incidentId === 'string' && UUID_PATTERN.test(incidentId)) {
      onOpenIncident(incidentId);
    }
  };

  const subscription = notifications.addNotificationResponseReceivedListener(handleResponse);
  handleResponse(notifications.getLastNotificationResponse());

  return () => subscription.remove();
}
