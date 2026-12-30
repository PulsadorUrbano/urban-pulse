/// <reference types="jest" />
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { BACKEND_API_URL } from '@/constants/config';
import {
  registerPushDevice,
  subscribeToIncidentNotifications,
  unregisterPushDevice,
} from '@/services/push-notifications.service';
import type { AuthToken } from '@/types/token';

// Frontera nativa: ni permisos, ni almacenamiento, ni servidores de Expo reales.
jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 5 },
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  getLastNotificationResponse: jest.fn(),
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
}));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));

const notificationsMock = jest.mocked(Notifications);
const secureStoreMock = jest.mocked(SecureStore);
const fetchMock = jest.fn();

const ENDPOINT = `${BACKEND_API_URL}/devices/push-token`;
const PUSH_TOKEN = 'ExponentPushToken[prueba]';
const INCIDENT_ID = '6f1c2a3e-8b4d-4e5f-9a0b-1c2d3e4f5a6b';
const backendToken: AuthToken = { accessToken: 'jwt-ana', source: 'backend' };
const mockToken: AuthToken = { accessToken: 'mock.x.simulated', source: 'mock' };

const originalFetch = globalThis.fetch;
const originalPlatform = Platform.OS;
const originalEnvironment = Constants.executionEnvironment;
let warnSpy: jest.SpyInstance;

function setEnvironment(platform: typeof Platform.OS, environment: ExecutionEnvironment) {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: platform });
  Object.defineProperty(Constants, 'executionEnvironment', {
    configurable: true,
    value: environment,
  });
}

function permission(status: 'granted' | 'denied') {
  return { status } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>;
}

function tap(identifier: string, data: Record<string, unknown> | undefined) {
  return {
    notification: { request: { identifier, content: { data } } },
  } as unknown as Notifications.NotificationResponse;
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const sentMethods = () => fetchMock.mock.calls.map(([, init]) => init.method);

beforeEach(() => {
  jest.resetAllMocks();
  setEnvironment('android', ExecutionEnvironment.Bare);
  warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  globalThis.fetch = fetchMock;
  fetchMock.mockResolvedValue({ ok: true, status: 204 });
  secureStoreMock.getItemAsync.mockResolvedValue(null);
  notificationsMock.getPermissionsAsync.mockResolvedValue(permission('granted'));
  notificationsMock.getExpoPushTokenAsync.mockResolvedValue({ type: 'expo', data: PUSH_TOKEN });
  notificationsMock.getLastNotificationResponse.mockReturnValue(null);
});

afterEach(() => warnSpy.mockRestore());

afterAll(() => {
  globalThis.fetch = originalFetch;
  setEnvironment(originalPlatform, originalEnvironment);
});

describe('registerPushDevice', () => {
  it('con permiso registra el móvil con el JWT y el token en el cuerpo', async () => {
    await registerPushDevice(backendToken);

    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      ENDPOINT,
      expect.objectContaining({
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer jwt-ana' },
        body: JSON.stringify({ token: PUSH_TOKEN }),
      }),
    );
  });

  it('crea el canal antes de pedir permiso y registra si se acepta', async () => {
    // Android 13+ responde "denied" también cuando nunca se ha preguntado.
    notificationsMock.getPermissionsAsync.mockResolvedValue(permission('denied'));
    notificationsMock.requestPermissionsAsync.mockResolvedValue(permission('granted'));

    await registerPushDevice(backendToken);

    const [channelOrder] = notificationsMock.setNotificationChannelAsync.mock.invocationCallOrder;
    const [requestOrder] = notificationsMock.requestPermissionsAsync.mock.invocationCallOrder;
    expect(channelOrder).toBeLessThan(requestOrder);
    expect(sentMethods()).toEqual(['PUT']);
  });

  it('si se rechaza no registra nada y recuerda que ya se preguntó', async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue(permission('denied'));
    notificationsMock.requestPermissionsAsync.mockResolvedValue(permission('denied'));

    await registerPushDevice(backendToken);

    expect(secureStoreMock.setItemAsync).toHaveBeenCalledTimes(1);
    expect(notificationsMock.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no vuelve a preguntar si ya se preguntó', async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue(permission('denied'));
    secureStoreMock.getItemAsync.mockResolvedValue('true');

    await registerPushDevice(backendToken);

    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['no hay conexión', () => fetchMock.mockRejectedValue(new Error('sin red'))],
    ['el backend rechaza', () => fetchMock.mockResolvedValue({ ok: false, status: 403 })],
    [
      'Expo no da el token',
      () => notificationsMock.getExpoPushTokenAsync.mockRejectedValue(new Error('sin proyecto')),
    ],
  ])('no lanza cuando %s y no escribe el token push en la consola', async (_case, fail) => {
    fail();

    await expect(registerPushDevice(backendToken)).resolves.toBeUndefined();

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls.flat().map(String).join(' ')).not.toContain(PUSH_TOKEN);
  });
});

describe('unregisterPushDevice', () => {
  it('elimina el móvil con el JWT de quien cierra sesión', async () => {
    await unregisterPushDevice(backendToken);

    expect(fetchMock).toHaveBeenCalledWith(
      ENDPOINT,
      expect.objectContaining({ method: 'DELETE', body: JSON.stringify({ token: PUSH_TOKEN }) }),
    );
  });

  it('sin permiso no pregunta ni llama al backend', async () => {
    notificationsMock.getPermissionsAsync.mockResolvedValue(permission('denied'));

    await unregisterPushDevice(backendToken);

    expect(notificationsMock.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('una baja lenta termina antes del alta siguiente', async () => {
    let finishDelete!: (value: unknown) => void;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => (finishDelete = resolve)));

    const removal = unregisterPushDevice(backendToken);
    const registration = registerPushDevice(backendToken);
    await flush();
    expect(sentMethods()).toEqual(['DELETE']);

    finishDelete({ ok: true, status: 204 });
    await Promise.all([removal, registration]);
    expect(sentMethods()).toEqual(['DELETE', 'PUT']);
  });

  it('una baja fallida no impide el alta siguiente', async () => {
    fetchMock.mockRejectedValueOnce(new Error('sin red'));

    await Promise.all([unregisterPushDevice(backendToken), registerPushDevice(backendToken)]);

    expect(sentMethods()).toEqual(['DELETE', 'PUT']);
  });
});

describe('entornos sin push', () => {
  it.each([
    ['iOS', 'ios', ExecutionEnvironment.Bare, backendToken],
    ['web', 'web', ExecutionEnvironment.Bare, backendToken],
    ['Expo Go en Android', 'android', ExecutionEnvironment.StoreClient, backendToken],
    ['una sesión del mock', 'android', ExecutionEnvironment.Bare, mockToken],
  ] as const)('en %s no hace nada', async (_case, platform, environment, authToken) => {
    setEnvironment(platform, environment);

    await registerPushDevice(authToken);
    await unregisterPushDevice(authToken);

    expect(notificationsMock.getPermissionsAsync).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('en iOS no escucha los avisos', () => {
    setEnvironment('ios', ExecutionEnvironment.Bare);

    subscribeToIncidentNotifications(jest.fn())();

    expect(notificationsMock.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
  });
});

describe('subscribeToIncidentNotifications', () => {
  const remove = jest.fn();
  let emitTap: (response: Notifications.NotificationResponse) => void;

  beforeEach(() => {
    notificationsMock.addNotificationResponseReceivedListener.mockImplementation((listener) => {
      emitTap = listener;
      return { remove } as unknown as ReturnType<
        typeof Notifications.addNotificationResponseReceivedListener
      >;
    });
  });

  it('abre la incidencia al tocar un aviso', () => {
    const onOpenIncident = jest.fn();
    subscribeToIncidentNotifications(onOpenIncident);

    emitTap(tap('aviso-1', { incidentId: INCIDENT_ID }));

    expect(onOpenIncident).toHaveBeenCalledTimes(1);
    expect(onOpenIncident).toHaveBeenCalledWith(INCIDENT_ID);
  });

  it('abre una sola vez el aviso que arrancó la app aunque llegue por las dos vías', () => {
    const opening = tap('aviso-1', { incidentId: INCIDENT_ID });
    notificationsMock.getLastNotificationResponse.mockReturnValue(opening);
    const onOpenIncident = jest.fn();
    subscribeToIncidentNotifications(onOpenIncident);

    emitTap(opening);

    expect(onOpenIncident).toHaveBeenCalledTimes(1);
    expect(notificationsMock.clearLastNotificationResponse).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['sin datos', undefined],
    ['sin incidencia', { url: '/login' }],
    ['con un identificador inválido', { incidentId: '../login' }],
  ])('ignora un aviso %s', (_case, data) => {
    const onOpenIncident = jest.fn();
    subscribeToIncidentNotifications(onOpenIncident);

    emitTap(tap('aviso-1', data));

    expect(onOpenIncident).not.toHaveBeenCalled();
  });

  it('deja de escuchar al desuscribirse', () => {
    subscribeToIncidentNotifications(jest.fn())();

    expect(remove).toHaveBeenCalledTimes(1);
  });
});
