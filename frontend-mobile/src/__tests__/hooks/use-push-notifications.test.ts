/// <reference types="jest" />
import { renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';

import { usePushNotifications } from '@/hooks/use-push-notifications';
import { useSession, type SessionContextValue } from '@/hooks/use-session';
import {
  registerPushDevice,
  subscribeToIncidentNotifications,
} from '@/services/push-notifications.service';
import type { UserRole } from '@/types/user';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/hooks/use-session', () => ({ useSession: jest.fn() }));
jest.mock('@/services/push-notifications.service', () => ({
  registerPushDevice: jest.fn(),
  subscribeToIncidentNotifications: jest.fn(),
}));

const useSessionMock = jest.mocked(useSession);
const registerMock = jest.mocked(registerPushDevice);
const subscribeMock = jest.mocked(subscribeToIncidentNotifications);
const unsubscribe = jest.fn();
const token = { accessToken: 'jwt', source: 'backend' } as const;

function mockSession(role: UserRole | null, sessionToken: SessionContextValue['token']) {
  useSessionMock.mockReturnValue({
    user: role ? { role } : null,
    token: sessionToken,
  } as SessionContextValue);
}

beforeEach(() => {
  jest.clearAllMocks();
  registerMock.mockResolvedValue(undefined);
  subscribeMock.mockReturnValue(unsubscribe);
});

describe('usePushNotifications', () => {
  it('registra el móvil del ciudadano una vez aunque se vuelva a renderizar', async () => {
    mockSession('civic', token);
    const { rerender } = await renderHook(() => usePushNotifications());
    await rerender(undefined);

    expect(registerMock).toHaveBeenCalledTimes(1);
    expect(registerMock).toHaveBeenCalledWith(token);
  });

  it.each([
    ['no hay sesión', null, null],
    ['falta el token', 'civic', null],
    ['no es un ciudadano', 'technician', token],
  ] as const)('no registra el móvil si %s', async (_case, role, sessionToken) => {
    mockSession(role, sessionToken);
    await renderHook(() => usePushNotifications());

    expect(registerMock).not.toHaveBeenCalled();
  });

  it('abre el detalle de la incidencia del aviso y deja de escuchar al desmontar', async () => {
    mockSession('civic', token);
    const { unmount } = await renderHook(() => usePushNotifications());

    subscribeMock.mock.calls[0][0]('incidencia-1');
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/incidents/[id]',
      params: { id: 'incidencia-1' },
    });

    await unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
