import type { DependencyList } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { THEME_STORAGE_KEY, useTheme } from '../../hooks/use-theme';
import { createHookHarness } from './hook-harness';

const mocks = vi.hoisted(() => ({
  useState: vi.fn(),
  useEffect: vi.fn(),
  useCallback: vi.fn(),
}));

vi.mock('react', () => ({
  useState: mocks.useState,
  useEffect: mocks.useEffect,
  useCallback: mocks.useCallback,
}));

let harness: ReturnType<typeof createHookHarness>;
let storage: Map<string, string>;
let toggleClass: ReturnType<typeof vi.fn>;
let colorSchemeStyle: { colorScheme: string };

function setupEnvironment(options: { stored?: string | null; prefersDark?: boolean; throwStorage?: boolean } = {}) {
  storage = new Map<string, string>();
  if (options.stored !== undefined && options.stored !== null) {
    storage.set(THEME_STORAGE_KEY, options.stored);
  }

  const localStorage = {
    getItem: vi.fn((key: string) => {
      if (options.throwStorage) throw new Error('Storage bloqueado');
      return storage.get(key) ?? null;
    }),
    setItem: vi.fn((key: string, value: string) => {
      if (options.throwStorage) throw new Error('Storage bloqueado');
      storage.set(key, value);
    }),
  };

  const matchMedia = vi.fn(() => ({ matches: options.prefersDark ?? false }));
  toggleClass = vi.fn();
  colorSchemeStyle = { colorScheme: '' };

  vi.stubGlobal('window', { localStorage, matchMedia });
  vi.stubGlobal('document', {
    documentElement: {
      classList: { toggle: toggleClass },
      style: colorSchemeStyle,
    },
  });

  return { localStorage, matchMedia };
}

function renderTheme() {
  return harness.render(() => useTheme());
}

beforeEach(() => {
  vi.clearAllMocks();
  harness = createHookHarness();
  mocks.useState.mockImplementation(harness.useState);
  mocks.useEffect.mockImplementation(harness.useEffect);
  mocks.useCallback.mockImplementation((callback: unknown, dependencies: DependencyList) =>
    harness.useMemo(() => callback, dependencies),
  );
});

afterEach(() => {
  harness.unmount();
  vi.unstubAllGlobals();
});

it('lee el tema oscuro guardado en localStorage y sincroniza clase y colorScheme', () => {
  const { localStorage, matchMedia } = setupEnvironment({ stored: 'dark', prefersDark: false });

  const state = renderTheme();

  expect(state.isDarkMode).toBe(true);
  expect(matchMedia).not.toHaveBeenCalled();
  expect(toggleClass).toHaveBeenCalledWith('dark', true);
  expect(colorSchemeStyle.colorScheme).toBe('dark');
  expect(localStorage.setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, 'dark');
});

it('respeta el tema claro guardado aunque el sistema prefiera oscuro', () => {
  const { matchMedia } = setupEnvironment({ stored: 'light', prefersDark: true });

  const state = renderTheme();

  expect(state.isDarkMode).toBe(false);
  expect(matchMedia).not.toHaveBeenCalled();
  expect(toggleClass).toHaveBeenCalledWith('dark', false);
  expect(colorSchemeStyle.colorScheme).toBe('light');
});

it('usa la preferencia del sistema cuando no existe un tema guardado', () => {
  const { localStorage, matchMedia } = setupEnvironment({ prefersDark: true });

  const state = renderTheme();

  expect(state.isDarkMode).toBe(true);
  expect(matchMedia).toHaveBeenCalledWith('(prefers-color-scheme: dark)');
  expect(toggleClass).toHaveBeenCalledWith('dark', true);
  expect(colorSchemeStyle.colorScheme).toBe('dark');
  expect(localStorage.setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, 'dark');
});

it('alterna el tema y actualiza DOM y localStorage', () => {
  const { localStorage } = setupEnvironment({ prefersDark: false });

  const initial = renderTheme();
  expect(initial.isDarkMode).toBe(false);

  initial.toggleTheme();
  const afterDark = renderTheme();

  expect(afterDark.isDarkMode).toBe(true);
  expect(toggleClass).toHaveBeenLastCalledWith('dark', true);
  expect(colorSchemeStyle.colorScheme).toBe('dark');
  expect(localStorage.setItem).toHaveBeenLastCalledWith(THEME_STORAGE_KEY, 'dark');

  afterDark.toggleTheme();
  const afterLight = renderTheme();

  expect(afterLight.isDarkMode).toBe(false);
  expect(toggleClass).toHaveBeenLastCalledWith('dark', false);
  expect(colorSchemeStyle.colorScheme).toBe('light');
  expect(localStorage.setItem).toHaveBeenLastCalledWith(THEME_STORAGE_KEY, 'light');
});

it('tolera errores de acceso a localStorage usando la preferencia del sistema', () => {
  setupEnvironment({ prefersDark: true, throwStorage: true });

  const state = renderTheme();

  expect(state.isDarkMode).toBe(true);
  expect(toggleClass).toHaveBeenCalledWith('dark', true);
  expect(colorSchemeStyle.colorScheme).toBe('dark');
});
