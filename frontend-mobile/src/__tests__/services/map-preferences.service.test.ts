/// <reference types="jest" />
import * as SecureStore from 'expo-secure-store';

import {
  loadZenModePreference,
  saveZenModePreference,
} from '@/services/map-preferences.service';

// Mock de SecureStore: los tests no tocan el almacenamiento nativo.
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));

const ZEN_MODE_STORAGE_KEY = 'urbanpulse.map.zenMode';
const getItemAsyncMock = jest.mocked(SecureStore.getItemAsync);
const setItemAsyncMock = jest.mocked(SecureStore.setItemAsync);

describe('map-preferences.service', () => {
  beforeEach(() => {
    getItemAsyncMock.mockReset();
    setItemAsyncMock.mockReset();
  });

  it('con "true" guardado devuelve true', async () => {
    getItemAsyncMock.mockResolvedValue('true');

    await expect(loadZenModePreference()).resolves.toBe(true);
    expect(getItemAsyncMock).toHaveBeenCalledWith(ZEN_MODE_STORAGE_KEY);
  });

  it.each([['false'], [null], ['valor-raro']])('con %p guardado devuelve false', async (stored) => {
    getItemAsyncMock.mockResolvedValue(stored);

    await expect(loadZenModePreference()).resolves.toBe(false);
  });

  it('si SecureStore falla al leer devuelve false sin lanzar', async () => {
    getItemAsyncMock.mockRejectedValue(new Error('keychain'));

    await expect(loadZenModePreference()).resolves.toBe(false);
  });

  it.each([
    [true, 'true'],
    [false, 'false'],
  ])('guarda %p como %p', async (isEnabled, storedValue) => {
    setItemAsyncMock.mockResolvedValue();

    await saveZenModePreference(isEnabled);

    expect(setItemAsyncMock).toHaveBeenCalledWith(ZEN_MODE_STORAGE_KEY, storedValue);
  });

  it('si SecureStore falla al guardar no lanza', async () => {
    setItemAsyncMock.mockRejectedValue(new Error('keychain'));

    await expect(saveZenModePreference(true)).resolves.toBeUndefined();
  });
});
