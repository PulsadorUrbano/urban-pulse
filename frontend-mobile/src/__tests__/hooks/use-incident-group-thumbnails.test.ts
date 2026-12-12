/// <reference types="jest" />
import { renderHook, waitFor } from '@testing-library/react-native';

import { useIncidentGroupThumbnails } from '@/hooks/use-incident-group-thumbnails';
import { fetchIncidentById } from '@/services/incident.service';
import type { FetchIncidentDetailResult } from '@/types/incident';
import type { AuthToken } from '@/types/token';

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

const BACKEND_TOKEN: AuthToken = { accessToken: 'jwt-backend-test', source: 'backend' };
const CIVIC_ID = 'civic-1';

type ThumbnailProps = {
  incidentIds: string[] | null;
  civicId: string | null;
  token: AuthToken | null;
};

// Detalle mínimo con las URLs de foto indicadas (vacío = sin fotos).
function buildDetailResult(incidentId: string, imageUrls: string[]): FetchIncidentDetailResult {
  return {
    source: 'backend',
    incident: {
      id: incidentId,
      title: `Incidencia ${incidentId}`,
      description: null,
      civicId: CIVIC_ID,
      categoryId: null,
      category: null,
      urbanAssetId: null,
      location: { latitude: 36.72, longitude: -4.42, accuracy: null, createdAt: "2026-12-04T10:00:00.000Z" },
      images: imageUrls.map((url, index) => ({
        id: `${incidentId}-img-${index}`,
        url,
        mimeType: 'image/jpeg',
        createdAt: '2026-12-04T10:00:00.000Z',
      })),
      status: 'reported',
      priority: 'low',
      createdAt: '2026-12-04T10:00:00.000Z',
    },
  };
}

function renderThumbnailsHook(initialProps: ThumbnailProps) {
  return renderHook(
    ({ incidentIds, civicId, token }: ThumbnailProps) =>
      useIncidentGroupThumbnails(incidentIds, civicId, token),
    { initialProps },
  );
}

describe('useIncidentGroupThumbnails', () => {
  beforeEach(() => {
    mockedFetchIncidentById.mockReset();
  });

  it('sin grupo no hace peticiones ni está cargando', async () => {
    const { result } = await renderThumbnailsHook({
      incidentIds: null,
      civicId: CIVIC_ID,
      token: BACKEND_TOKEN,
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.thumbnailUrlById).toEqual({});
    expect(mockedFetchIncidentById).not.toHaveBeenCalled();
  });

  it('sin token no hace peticiones', async () => {
    const { result } = await renderThumbnailsHook({
      incidentIds: ['a', 'b'],
      civicId: CIVIC_ID,
      token: null,
    });

    expect(result.current.isLoading).toBe(false);
    expect(mockedFetchIncidentById).not.toHaveBeenCalled();
  });

  it('devuelve la primera foto de cada incidencia y null si no tiene', async () => {
    mockedFetchIncidentById.mockImplementation(async (incidentId) =>
      incidentId === 'a'
        ? buildDetailResult('a', ['https://picsum.photos/seed/a/200', 'https://picsum.photos/seed/a2/200'])
        : buildDetailResult(incidentId, []),
    );

    const { result } = await renderThumbnailsHook({
      incidentIds: ['a', 'b'],
      civicId: CIVIC_ID,
      token: BACKEND_TOKEN,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.thumbnailUrlById).toEqual({
      a: 'https://picsum.photos/seed/a/200',
      b: null,
    });
    expect(mockedFetchIncidentById).toHaveBeenCalledWith('a', BACKEND_TOKEN);
    expect(mockedFetchIncidentById).toHaveBeenCalledWith('b', BACKEND_TOKEN);
  });

  it('si falla un detalle, esa incidencia queda sin miniatura y el resto se muestra', async () => {
    mockedFetchIncidentById.mockImplementation(async (incidentId) => {
      if (incidentId === 'a') throw new Error('Sin conexión');
      return buildDetailResult(incidentId, ['https://picsum.photos/seed/b/200']);
    });

    const { result } = await renderThumbnailsHook({
      incidentIds: ['a', 'b'],
      civicId: CIVIC_ID,
      token: BACKEND_TOKEN,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.thumbnailUrlById).toEqual({
      a: null,
      b: 'https://picsum.photos/seed/b/200',
    });
  });

  it('descarta la respuesta tardía de un grupo anterior', async () => {
    let resolveFirstGroup: (value: FetchIncidentDetailResult) => void = () => {};
    mockedFetchIncidentById.mockImplementation((incidentId) =>
      incidentId === 'a'
        ? new Promise<FetchIncidentDetailResult>((resolve) => {
            resolveFirstGroup = resolve;
          })
        : Promise.resolve(buildDetailResult(incidentId, ['https://picsum.photos/seed/c/200'])),
    );

    const { result, rerender } = await renderThumbnailsHook({
      incidentIds: ['a'],
      civicId: CIVIC_ID,
      token: BACKEND_TOKEN,
    });
    await rerender({ incidentIds: ['c'], civicId: CIVIC_ID, token: BACKEND_TOKEN });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    resolveFirstGroup(buildDetailResult('a', ['https://picsum.photos/seed/a/200']));
    await waitFor(() =>
      expect(result.current.thumbnailUrlById).toEqual({ c: 'https://picsum.photos/seed/c/200' }),
    );
  });

  it('al cambiar de cuenta no muestra las miniaturas de la anterior', async () => {
    mockedFetchIncidentById.mockImplementation(async (incidentId) =>
      buildDetailResult(incidentId, ['https://picsum.photos/seed/a/200']),
    );

    const { result, rerender } = await renderThumbnailsHook({
      incidentIds: ['a'],
      civicId: CIVIC_ID,
      token: BACKEND_TOKEN,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    // La petición de la cuenta nueva queda pendiente: mientras tanto no deben
    // verse las miniaturas de la cuenta anterior.
    mockedFetchIncidentById.mockImplementation(() => new Promise(() => {}));

    await rerender({
      incidentIds: ['a'],
      civicId: 'civic-2',
      token: { accessToken: 'jwt-otra-cuenta', source: 'backend' },
    });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.thumbnailUrlById).toEqual({});
  });
});
