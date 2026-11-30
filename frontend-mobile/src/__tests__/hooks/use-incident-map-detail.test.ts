/// <reference types="jest" />
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { BACKEND_FALLBACK_NOTICE } from '@/constants/messages';
import { useIncidentMapDetail } from '@/hooks/use-incident-map-detail';
import {
  QUERY_MISSING_TOKEN_MESSAGE,
  fetchIncidentById,
} from '@/services/incident.service';
import type { CreatedIncidentImage } from '@/types/incident';
import type { AuthToken } from '@/types/token';

// Se mockea solo `fetchIncidentById`; `QUERY_MISSING_TOKEN_MESSAGE` se conserva real
// para que el hook exponga el mismo mensaje de sesión que la app.
jest.mock('@/services/incident.service', () => {
  const actualService = jest.requireActual<typeof import('@/services/incident.service')>(
    '@/services/incident.service',
  );
  return {
    ...actualService,
    fetchIncidentById: jest.fn(),
  };
});

const mockedFetchIncidentById = jest.mocked(fetchIncidentById);

const DEFAULT_IMAGE_LOAD_ERROR_MESSAGE =
  'No se pudieron cargar las fotos de la incidencia. Inténtalo de nuevo.';

const BACKEND_TOKEN: AuthToken = { accessToken: 'jwt-backend-test', source: 'backend' };

type DetailProps = {
  selectedIncidentId: string | null;
  civicId: string | null;
  token: AuthToken | null;
};

const incidentImagesFixture: CreatedIncidentImage[] = [
  {
    id: 'img-1',
    url: 'https://picsum.photos/seed/bache/800/600',
    mimeType: 'image/jpeg',
    createdAt: '2026-10-20T10:05:00.000Z',
  },
];

const otherIncidentImagesFixture: CreatedIncidentImage[] = [
  {
    id: 'img-2',
    url: 'https://picsum.photos/seed/farola/800/600',
    mimeType: 'image/jpeg',
    createdAt: '2026-10-18T08:40:00.000Z',
  },
];

// Construye una respuesta de detalle mínima con las fotos indicadas.
function buildDetailResult(
  incidentId: string,
  images: CreatedIncidentImage[],
  source: 'backend' | 'mock',
): Awaited<ReturnType<typeof fetchIncidentById>> {
  return {
    incident: {
      id: incidentId,
      title: 'Incidencia de prueba',
      description: null,
      civicId: 'civic-1',
      categoryId: 'cat-road',
      category: 'Vía pública',
      urbanAssetId: null,
      location: { latitude: 40.4168, longitude: -3.7038, accuracy: null, createdAt: '2026-10-20T10:00:00.000Z' },
      images,
      createdAt: '2026-10-20T10:00:00.000Z',
      status: 'reported',
      priority: 'medium',
    },
    source,
  };
}

type FetchIncidentByIdResolution = Awaited<ReturnType<typeof fetchIncidentById>>;

// Crea una promesa cuya resolución o rechazo controla el test desde fuera.
function createDeferred<T>() {
  let resolvePromise: (value: T) => void = () => undefined;
  let rejectPromise: (reason: unknown) => void = () => undefined;
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  return { promise, resolve: resolvePromise, reject: rejectPromise };
}

// Vacía los microtasks pendientes dentro de act para que los setState se apliquen.
async function flushPendingMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('useIncidentMapDetail', () => {
  beforeEach(() => {
    mockedFetchIncidentById.mockReset();
  });

  it('sin selección no llama a fetchIncidentById y deja el estado vacío', async () => {
    const { result } = await renderHook(() =>
      useIncidentMapDetail(null, 'civic-1', BACKEND_TOKEN),
    );

    await flushPendingMicrotasks();

    expect(mockedFetchIncidentById).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual([]);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.backendFallbackNotice).toBeNull();
  });

  it('con civicId null no llama a fetchIncidentById aunque haya selección', async () => {
    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', null, BACKEND_TOKEN),
    );

    await flushPendingMicrotasks();

    expect(mockedFetchIncidentById).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual([]);
    expect(result.current.errorMessage).toBeNull();
  });

  it('con selección y civicId pero sin token no llama al servicio y expone el mensaje de sesión', async () => {
    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', null),
    );

    await flushPendingMicrotasks();

    expect(mockedFetchIncidentById).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.errorMessage).toBe(QUERY_MISSING_TOKEN_MESSAGE);
    expect(result.current.images).toEqual([]);
    expect(result.current.backendFallbackNotice).toBeNull();
  });

  it('llama a fetchIncidentById con el id seleccionado y { accessToken, source }', async () => {
    mockedFetchIncidentById.mockResolvedValueOnce(
      buildDetailResult('inc-1', incidentImagesFixture, 'backend'),
    );

    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', BACKEND_TOKEN),
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockedFetchIncidentById).toHaveBeenCalledTimes(1);
    expect(mockedFetchIncidentById).toHaveBeenCalledWith('inc-1', {
      accessToken: 'jwt-backend-test',
      source: 'backend',
    });
  });

  it('al cargar isLoading es true primero y después llegan las fotos con isLoading en false', async () => {
    const pendingLoad = createDeferred<FetchIncidentByIdResolution>();
    mockedFetchIncidentById.mockReturnValueOnce(pendingLoad.promise);

    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', BACKEND_TOKEN),
    );

    expect(result.current.isLoading).toBe(true);
    expect(result.current.images).toEqual([]);

    await act(async () => {
      pendingLoad.resolve(buildDetailResult('inc-1', incidentImagesFixture, 'backend'));
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual(incidentImagesFixture);
    expect(result.current.errorMessage).toBeNull();
  });

  it('con source "mock" expone backendFallbackNotice con el mensaje exacto', async () => {
    mockedFetchIncidentById.mockResolvedValueOnce(
      buildDetailResult('inc-1', incidentImagesFixture, 'mock'),
    );

    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', BACKEND_TOKEN),
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.backendFallbackNotice).toBe(BACKEND_FALLBACK_NOTICE);
    expect(result.current.images).toEqual(incidentImagesFixture);
  });

  it('con source "backend" deja backendFallbackNotice en null', async () => {
    mockedFetchIncidentById.mockResolvedValueOnce(
      buildDetailResult('inc-1', incidentImagesFixture, 'backend'),
    );

    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', BACKEND_TOKEN),
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.backendFallbackNotice).toBeNull();
  });

  it('un error de tipo Error expone su mensaje y deja isLoading en false', async () => {
    mockedFetchIncidentById.mockRejectedValueOnce(new Error('Incidencia no encontrada.'));

    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', BACKEND_TOKEN),
    );

    await waitFor(() => {
      expect(result.current.errorMessage).toBe('Incidencia no encontrada.');
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual([]);
  });

  it('un rechazo que no es Error usa el mensaje genérico de carga de fotos', async () => {
    mockedFetchIncidentById.mockRejectedValueOnce('fallo desconocido');

    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', BACKEND_TOKEN),
    );

    await waitFor(() => {
      expect(result.current.errorMessage).toBe(DEFAULT_IMAGE_LOAD_ERROR_MESSAGE);
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual([]);
  });

  it('retry relanza la petición, vuelve a estado de carga y, si tiene éxito, el error desaparece', async () => {
    mockedFetchIncidentById.mockRejectedValueOnce(new Error('Primer fallo.'));

    const { result } = await renderHook(() =>
      useIncidentMapDetail('inc-1', 'civic-1', BACKEND_TOKEN),
    );

    await waitFor(() => {
      expect(result.current.errorMessage).toBe('Primer fallo.');
    });

    const retryLoad = createDeferred<FetchIncidentByIdResolution>();
    mockedFetchIncidentById.mockReturnValueOnce(retryLoad.promise);

    await act(() => {
      result.current.retry();
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.errorMessage).toBeNull();
    expect(mockedFetchIncidentById).toHaveBeenCalledTimes(2);
    expect(mockedFetchIncidentById).toHaveBeenLastCalledWith('inc-1', {
      accessToken: 'jwt-backend-test',
      source: 'backend',
    });

    await act(async () => {
      retryLoad.resolve(buildDetailResult('inc-1', incidentImagesFixture, 'backend'));
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.images).toEqual(incidentImagesFixture);
  });

  it('una respuesta tardía tras cambiar de selección se ignora y no muestra fotos de la selección anterior', async () => {
    const firstLoad = createDeferred<FetchIncidentByIdResolution>();
    const secondLoad = createDeferred<FetchIncidentByIdResolution>();
    mockedFetchIncidentById
      .mockReturnValueOnce(firstLoad.promise)
      .mockReturnValueOnce(secondLoad.promise);

    const { result, rerender } = await renderHook(
      ({ selectedIncidentId, civicId, token }: DetailProps) =>
        useIncidentMapDetail(selectedIncidentId, civicId, token),
      {
        initialProps: {
          selectedIncidentId: 'inc-1',
          civicId: 'civic-1',
          token: BACKEND_TOKEN,
        } as DetailProps,
      },
    );

    await act(() => {
      rerender({ selectedIncidentId: 'inc-2', civicId: 'civic-1', token: BACKEND_TOKEN });
    });

    await act(async () => {
      secondLoad.resolve(buildDetailResult('inc-2', otherIncidentImagesFixture, 'backend'));
    });
    await act(async () => {
      firstLoad.resolve(buildDetailResult('inc-1', incidentImagesFixture, 'mock'));
    });

    expect(result.current.images).toEqual(otherIncidentImagesFixture);
    expect(result.current.backendFallbackNotice).toBeNull();
    expect(result.current.isLoading).toBe(false);
    expect(result.current.errorMessage).toBeNull();
  });

  it('un error tardío de la selección anterior no pisa el resultado de la selección nueva', async () => {
    const firstLoad = createDeferred<FetchIncidentByIdResolution>();
    const secondLoad = createDeferred<FetchIncidentByIdResolution>();
    mockedFetchIncidentById
      .mockReturnValueOnce(firstLoad.promise)
      .mockReturnValueOnce(secondLoad.promise);

    const { result, rerender } = await renderHook(
      ({ selectedIncidentId, civicId, token }: DetailProps) =>
        useIncidentMapDetail(selectedIncidentId, civicId, token),
      {
        initialProps: {
          selectedIncidentId: 'inc-1',
          civicId: 'civic-1',
          token: BACKEND_TOKEN,
        } as DetailProps,
      },
    );

    await act(() => {
      rerender({ selectedIncidentId: 'inc-2', civicId: 'civic-1', token: BACKEND_TOKEN });
    });

    await act(async () => {
      secondLoad.resolve(buildDetailResult('inc-2', otherIncidentImagesFixture, 'backend'));
    });
    await act(async () => {
      firstLoad.reject(new Error('Fallo de la selección anterior.'));
    });

    expect(result.current.errorMessage).toBeNull();
    expect(result.current.images).toEqual(otherIncidentImagesFixture);
  });

  it('una respuesta tardía tras cambiar de civicId se ignora y no muestra fotos de otra cuenta', async () => {
    const firstLoad = createDeferred<FetchIncidentByIdResolution>();
    const secondLoad = createDeferred<FetchIncidentByIdResolution>();
    mockedFetchIncidentById
      .mockReturnValueOnce(firstLoad.promise)
      .mockReturnValueOnce(secondLoad.promise);

    const { result, rerender } = await renderHook(
      ({ selectedIncidentId, civicId, token }: DetailProps) =>
        useIncidentMapDetail(selectedIncidentId, civicId, token),
      {
        initialProps: {
          selectedIncidentId: 'inc-1',
          civicId: 'civic-1',
          token: BACKEND_TOKEN,
        } as DetailProps,
      },
    );

    await act(() => {
      rerender({ selectedIncidentId: 'inc-1', civicId: 'civic-2', token: BACKEND_TOKEN });
    });

    expect(mockedFetchIncidentById).toHaveBeenLastCalledWith('inc-1', {
      accessToken: 'jwt-backend-test',
      source: 'backend',
    });

    await act(async () => {
      firstLoad.resolve(buildDetailResult('inc-1', incidentImagesFixture, 'mock'));
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.images).toEqual([]);
    expect(result.current.backendFallbackNotice).toBeNull();

    await act(async () => {
      secondLoad.resolve(buildDetailResult('inc-1', otherIncidentImagesFixture, 'backend'));
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual(otherIncidentImagesFixture);
  });

  it('una respuesta tardía tras cambiar de token se ignora y no muestra fotos de otra cuenta', async () => {
    const firstLoad = createDeferred<FetchIncidentByIdResolution>();
    const secondLoad = createDeferred<FetchIncidentByIdResolution>();
    mockedFetchIncidentById
      .mockReturnValueOnce(firstLoad.promise)
      .mockReturnValueOnce(secondLoad.promise);

    const rotatedToken: AuthToken = { accessToken: 'jwt-rotated-test', source: 'backend' };
    const { result, rerender } = await renderHook(
      ({ selectedIncidentId, civicId, token }: DetailProps) =>
        useIncidentMapDetail(selectedIncidentId, civicId, token),
      {
        initialProps: {
          selectedIncidentId: 'inc-1',
          civicId: 'civic-1',
          token: BACKEND_TOKEN,
        } as DetailProps,
      },
    );

    await act(() => {
      rerender({ selectedIncidentId: 'inc-1', civicId: 'civic-1', token: rotatedToken });
    });

    expect(mockedFetchIncidentById).toHaveBeenLastCalledWith('inc-1', {
      accessToken: 'jwt-rotated-test',
      source: 'backend',
    });

    await act(async () => {
      firstLoad.resolve(buildDetailResult('inc-1', incidentImagesFixture, 'backend'));
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.images).toEqual([]);

    await act(async () => {
      secondLoad.resolve(buildDetailResult('inc-1', otherIncidentImagesFixture, 'backend'));
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual(otherIncidentImagesFixture);
  });

  it('deseleccionar (selección a null) deja images en []', async () => {
    mockedFetchIncidentById.mockResolvedValueOnce(
      buildDetailResult('inc-1', incidentImagesFixture, 'backend'),
    );

    const { result, rerender } = await renderHook(
      ({ selectedIncidentId, civicId, token }: DetailProps) =>
        useIncidentMapDetail(selectedIncidentId, civicId, token),
      {
        initialProps: {
          selectedIncidentId: 'inc-1',
          civicId: 'civic-1',
          token: BACKEND_TOKEN,
        } as DetailProps,
      },
    );

    await waitFor(() => {
      expect(result.current.images).toEqual(incidentImagesFixture);
    });

    await act(() => {
      rerender({ selectedIncidentId: null, civicId: 'civic-1', token: BACKEND_TOKEN });
    });

    expect(result.current.images).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.backendFallbackNotice).toBeNull();
    expect(mockedFetchIncidentById).toHaveBeenCalledTimes(1);
  });

  it('un objeto token nuevo con el mismo accessToken y source no relanza la petición', async () => {
    mockedFetchIncidentById.mockResolvedValueOnce(
      buildDetailResult('inc-1', incidentImagesFixture, 'backend'),
    );

    const { result, rerender } = await renderHook(
      ({ selectedIncidentId, civicId, token }: DetailProps) =>
        useIncidentMapDetail(selectedIncidentId, civicId, token),
      {
        initialProps: {
          selectedIncidentId: 'inc-1',
          civicId: 'civic-1',
          token: { ...BACKEND_TOKEN } as AuthToken,
        } as DetailProps,
      },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    await act(() => {
      rerender({
        selectedIncidentId: 'inc-1',
        civicId: 'civic-1',
        token: { accessToken: 'jwt-backend-test', source: 'backend' },
      });
    });
    await flushPendingMicrotasks();

    expect(mockedFetchIncidentById).toHaveBeenCalledTimes(1);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.images).toEqual(incidentImagesFixture);
  });
});
