import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useAuth } from '../../hooks/use-auth';
import { SESSION_STORAGE_KEY } from '../../services/session-storage.service';
import type { CurrentSession } from '../../types/auth';
import { createHookHarness, deferred, flushPromises } from './hook-harness';

const dobles = vi.hoisted(() => ({ estado: vi.fn(), efecto: vi.fn(), callback: vi.fn(), actual: vi.fn(), restaurar: vi.fn() }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(),
  useState: dobles.estado, useEffect: dobles.efecto, useCallback: dobles.callback,
}));
vi.mock('../../services/auth.service', async (original) => ({
  ...await original<typeof import('../../services/auth.service')>(), getCurrentSession: dobles.actual, restoreSession: dobles.restaurar,
}));
let arnes: ReturnType<typeof createHookHarness>;
let sincronizar: (evento: { key: string }) => void;
const sesion: CurrentSession = { user: { id: 'cuenta', username: 'audit', email: 'audit@example.test',
  source: 'backend', role: 'auditor', phone: null }, token: { accessToken: 'jwt', source: 'backend' },
  session: { storage: 'localStorage', expiresAt: null } };
beforeEach(() => {
  vi.clearAllMocks(); arnes = createHookHarness();
  dobles.estado.mockImplementation(arnes.useState); dobles.efecto.mockImplementation(arnes.useEffect);
  dobles.callback.mockImplementation((fn: () => void, deps: unknown[]) => arnes.useMemo(() => fn, deps));
  vi.stubGlobal('window', { addEventListener: vi.fn((nombre, callback) => { if (nombre === 'storage') sincronizar = callback; }), removeEventListener: vi.fn() });
});
afterEach(() => { arnes.unmount(); vi.unstubAllGlobals(); });
it('logout desde otra pestaña invalida la sesión sin que una restauración tardía la recupere', async () => {
  const pendiente = deferred<CurrentSession | null>();
  dobles.actual.mockReturnValue(sesion); dobles.restaurar.mockReturnValue(pendiente.promise);
  const render = () => arnes.render(() => useAuth());
  render();
  dobles.actual.mockReturnValue(null); sincronizar({ key: SESSION_STORAGE_KEY });
  expect(render().user).toBeNull();
  pendiente.resolve(sesion); await flushPromises();
  expect(render().user).toBeNull();
});
it('cambiar de usuario en otra pestaña revalida la identidad y no reacciona a claves ajenas', async () => {
  dobles.actual.mockReturnValue(sesion); dobles.restaurar.mockReturnValue(new Promise(() => {}));
  const render = () => arnes.render(() => useAuth()); render();
  dobles.actual.mockReturnValue({ ...sesion, user: { ...sesion.user, id: 'otra-cuenta' } });
  sincronizar({ key: 'urban_pulse_theme' }); expect(render().user?.id).toBe('cuenta');
  dobles.restaurar.mockResolvedValue({ ...sesion, user: { ...sesion.user, id: 'otra-cuenta' } });
  sincronizar({ key: SESSION_STORAGE_KEY }); expect(render().user).toBeNull();
  expect(render().isRestoringSession).toBe(true);
  await flushPromises(); expect(render().user?.id).toBe('otra-cuenta');
});
