/// <reference types="jest" />
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useMapZenMode } from '@/hooks/use-map-zen-mode';
import {
  loadZenModePreference,
  saveZenModePreference,
} from '@/services/map-preferences.service';

jest.mock('@/services/map-preferences.service', () => ({
  loadZenModePreference: jest.fn(),
  saveZenModePreference: jest.fn(),
}));

const loadZenModePreferenceMock = jest.mocked(loadZenModePreference);
const saveZenModePreferenceMock = jest.mocked(saveZenModePreference);

describe('useMapZenMode', () => {
  beforeEach(() => {
    loadZenModePreferenceMock.mockReset();
    saveZenModePreferenceMock.mockReset();
    saveZenModePreferenceMock.mockResolvedValue();
  });

  it('arranca en modo normal y aplica la preferencia guardada', async () => {
    loadZenModePreferenceMock.mockResolvedValue(true);

    const { result } = await renderHook(() => useMapZenMode());

    await waitFor(() => expect(result.current.isZenModeEnabled).toBe(true));
  });

  it('toggleZenMode cambia el modo y lo guarda', async () => {
    loadZenModePreferenceMock.mockResolvedValue(false);
    const { result } = await renderHook(() => useMapZenMode());
    await act(async () => {});

    await act(async () => {
      result.current.toggleZenMode();
    });

    expect(result.current.isZenModeEnabled).toBe(true);
    expect(saveZenModePreferenceMock).toHaveBeenLastCalledWith(true);

    await act(async () => {
      result.current.toggleZenMode();
    });

    expect(result.current.isZenModeEnabled).toBe(false);
    expect(saveZenModePreferenceMock).toHaveBeenLastCalledWith(false);
  });

  it('si la usuaria cambia el modo antes de terminar la lectura, su elección se mantiene', async () => {
    let resolveLoad: (value: boolean) => void = () => {};
    loadZenModePreferenceMock.mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );
    const { result } = await renderHook(() => useMapZenMode());

    await act(async () => {
      result.current.setZenModeEnabled(true);
    });
    await act(async () => {
      resolveLoad(false);
    });

    expect(result.current.isZenModeEnabled).toBe(true);
  });
});
