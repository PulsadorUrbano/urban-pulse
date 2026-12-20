/// <reference types="jest" />
import { router } from 'expo-router';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { IncidentMapSheet } from '@/components/incident-map-sheet';
import { STATUS_LABELS } from '@/components/incident-status-badge';
import type { CreatedIncidentImage } from '@/types/incident';
import type { MapIncident, MapIncidentDetailState } from '@/types/incident-map';
import { getCategoryColor } from '@/utils/map/category-colors';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  },
}));

// Se sustituye el visor de fotos por un `View` que expone las imágenes recibidas;
// su comportamiento interno ya está cubierto en `incident-photo-viewer.test.tsx`.
// `react-native-reanimated` arrastra `react-native-worklets`, cuyo módulo nativo no
// existe en Jest. Se sustituye `Animated.View` por un `View` que reenvía props; la
// animación `SlideInDown` no es observable en estos tests, así que solo se simula su API.
jest.mock('react-native-reanimated', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  const AnimatedView = (props: Record<string, unknown> & { children?: React.ReactNode }) =>
    mockReact.createElement(MockView, props, props.children);
  const slideInDownBuilder = {
    duration: () => slideInDownBuilder,
    delay: () => slideInDownBuilder,
  };

  return {
    __esModule: true,
    default: { View: AnimatedView },
    SlideInDown: slideInDownBuilder,
    // Misma API encadenable para la animación de salida.
    SlideOutDown: slideInDownBuilder,
    // Transición de cambio de tamaño, con la misma API encadenable.
    LinearTransition: slideInDownBuilder,
  };
});

jest.mock('@/components/incident-photo-viewer', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  return {
    IncidentPhotoViewer: (props: { images: { id: string }[] }) =>
      mockReact.createElement(MockView, {
        testID: 'incident-photo-viewer',
        accessibilityLabel: `visor con ${props.images.length} fotos`,
      }),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const safeAreaContext = jest.requireActual(
    'react-native-safe-area-context',
  ) as Record<string, unknown>;

  return {
    ...safeAreaContext,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 320, height: 640 }),
  };
});

const mockedRouterPush = router.push as jest.Mock;

function buildCreatedIncidentImage(index: number): CreatedIncidentImage {
  return {
    id: `image-${index}`,
    url: `https://picsum.photos/seed/sheet-${index}/800/600`,
    mimeType: 'image/jpeg',
    createdAt: '2026-10-24T10:00:00.000Z',
  };
}

function buildMapIncident(overrides: Partial<MapIncident> = {}): MapIncident {
  return {
    id: 'incident-42',
    title: 'Farola fundida en la calle Mayor',
    status: 'in_progress',
    category: 'Alumbrado',
    categoryId: 'category-lighting',
    latitude: 40.4168,
    longitude: -3.7038,
    createdAt: '2026-10-24T10:00:00.000Z',
    ...overrides,
  };
}

function buildDetail(overrides: Partial<MapIncidentDetailState> = {}): MapIncidentDetailState {
  return {
    isLoading: false,
    errorMessage: null,
    images: [],
    backendFallbackNotice: null,
    retry: jest.fn(),
    ...overrides,
  };
}

describe('IncidentMapSheet', () => {
  beforeEach(() => {
    mockedRouterPush.mockClear();
  });

  it('con incident null no renderiza nada', async () => {
    await render(<IncidentMapSheet incident={null} detail={buildDetail()} onClose={jest.fn()} />);

    expect(screen.queryByTestId('incident-map-sheet')).not.toBeOnTheScreen();
    expect(screen.queryByText('Ver detalle')).not.toBeOnTheScreen();
  });

  it('con una incidencia muestra su título', async () => {
    const incident = buildMapIncident({ title: 'Bache en la avenida' });

    await render(<IncidentMapSheet incident={incident} detail={buildDetail()} onClose={jest.fn()} />);

    expect(screen.getByTestId('incident-map-sheet')).toBeOnTheScreen();
    expect(screen.getByText('Bache en la avenida')).toBeOnTheScreen();
  });

  it.each([
    ['reported', 'Reportada'],
    ['in_progress', 'En curso'],
    ['resolved', 'Resuelta'],
  ] as const)('muestra la etiqueta de estado para "%s"', async (status, expectedLabel) => {
    await render(
      <IncidentMapSheet incident={buildMapIncident({ status })} detail={buildDetail()} onClose={jest.fn()} />,
    );

    expect(expectedLabel).toBe(STATUS_LABELS[status]);
    expect(screen.getByText(expectedLabel)).toBeOnTheScreen();
  });

  it('sin bottomOffset aplica bottom 0 al contenedor del sheet', async () => {
    await render(<IncidentMapSheet incident={buildMapIncident()} detail={buildDetail()} onClose={jest.fn()} />);

    const sheetStyle = StyleSheet.flatten(screen.getByTestId('incident-map-sheet').props.style);
    expect(sheetStyle.bottom).toBe(0);
  });

  it('con bottomOffset aplica ese valor a style.bottom del contenedor del sheet', async () => {
    await render(
      <IncidentMapSheet incident={buildMapIncident()} detail={buildDetail()} onClose={jest.fn()} bottomOffset={50} />,
    );

    const sheetStyle = StyleSheet.flatten(screen.getByTestId('incident-map-sheet').props.style);
    expect(sheetStyle.bottom).toBe(50);
  });

  it('muestra la categoría de la incidencia', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident({ category: 'Alumbrado' })}
        detail={buildDetail()} onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Alumbrado')).toBeOnTheScreen();
  });

  it('con category null muestra "Sin categoría"', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident({ category: null, categoryId: null })}
        detail={buildDetail()} onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Sin categoría')).toBeOnTheScreen();
  });

  it('con images vacío muestra "Sin imágenes" y no renderiza el visor', async () => {
    await render(
      <IncidentMapSheet incident={buildMapIncident()} detail={buildDetail({ images: [] })} onClose={jest.fn()} />,
    );

    expect(screen.getByTestId('incident-map-sheet-no-images')).toBeOnTheScreen();
    expect(screen.getByText('Sin imágenes')).toBeOnTheScreen();
    expect(screen.queryByTestId('incident-photo-viewer')).not.toBeOnTheScreen();
  });

  it('con imágenes renderiza el visor con todas ellas y no muestra "Sin imágenes"', async () => {
    const images = [buildCreatedIncidentImage(1), buildCreatedIncidentImage(2)];

    await render(
      <IncidentMapSheet incident={buildMapIncident()} detail={buildDetail({ images })} onClose={jest.fn()} />,
    );

    expect(screen.getByTestId('incident-photo-viewer')).toBeOnTheScreen();
    expect(screen.getByLabelText('visor con 2 fotos')).toBeOnTheScreen();
    expect(screen.queryByText('Sin imágenes')).not.toBeOnTheScreen();
  });

  it('"Ver detalle" navega con router.push a /incidents/<id>', async () => {
    await render(
      <IncidentMapSheet incident={buildMapIncident({ id: 'incident-42' })} detail={buildDetail()} onClose={jest.fn()} />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Ver detalle' }));

    expect(mockedRouterPush).toHaveBeenCalledTimes(1);
    expect(mockedRouterPush).toHaveBeenCalledWith('/incidents/incident-42');
  });

  it('"Ver detalle" usa el id de la incidencia actual tras cambiar de incidencia', async () => {
    const { rerender } = await render(
      <IncidentMapSheet incident={buildMapIncident({ id: 'incident-1' })} detail={buildDetail()} onClose={jest.fn()} />,
    );

    await rerender(
      <IncidentMapSheet incident={buildMapIncident({ id: 'incident-2' })} detail={buildDetail()} onClose={jest.fn()} />,
    );
    fireEvent.press(screen.getByRole('button', { name: 'Ver detalle' }));

    expect(mockedRouterPush).toHaveBeenCalledWith('/incidents/incident-2');
  });

  it('"Cerrar" llama a onClose una vez', async () => {
    const onClose = jest.fn();
    await render(<IncidentMapSheet incident={buildMapIncident()} detail={buildDetail()} onClose={onClose} />);

    fireEvent.press(screen.getByRole('button', { name: 'Cerrar' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockedRouterPush).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // Estados de la zona de fotos (detail.isLoading / detail.errorMessage / images)
  // ---------------------------------------------------------------------------

  it('con detail.isLoading muestra el indicador "Cargando fotos"', async () => {
    await render(
      <IncidentMapSheet incident={buildMapIncident()} detail={buildDetail({ isLoading: true })} onClose={jest.fn()} />,
    );

    expect(screen.getByLabelText('Cargando fotos')).toBeOnTheScreen();
  });

  it('con detail.isLoading no muestra el visor de fotos ni "Sin imágenes"', async () => {
    await render(
      <IncidentMapSheet incident={buildMapIncident()} detail={buildDetail({ isLoading: true })} onClose={jest.fn()} />,
    );

    expect(screen.queryByTestId('incident-photo-viewer')).not.toBeOnTheScreen();
    expect(screen.queryByText('Sin imágenes')).not.toBeOnTheScreen();
  });

  it('con detail.isLoading mantiene visibles título, estado y categoría', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident({ title: 'Socavón en la plaza', status: 'reported', category: 'Viales' })}
        detail={buildDetail({ isLoading: true })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Socavón en la plaza')).toBeOnTheScreen();
    expect(screen.getByText('Reportada')).toBeOnTheScreen();
    expect(screen.getByText('Viales')).toBeOnTheScreen();
  });

  it('con detail.errorMessage muestra el mensaje de error', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ errorMessage: 'No se pudieron cargar las fotos.' })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('No se pudieron cargar las fotos.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeOnTheScreen();
  });

  it('"Reintentar" llama a detail.retry una vez sin abrir la incidencia ni cerrar el sheet', async () => {
    const retry = jest.fn();
    const onClose = jest.fn();
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ errorMessage: 'Error de red', retry })}
        onClose={onClose}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Reintentar' }));

    expect(retry).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(mockedRouterPush).not.toHaveBeenCalled();
  });

  it('con detail.isLoading y errorMessage a la vez solo muestra el indicador de carga', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ isLoading: true, errorMessage: 'Error de red' })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByLabelText('Cargando fotos')).toBeOnTheScreen();
    expect(screen.queryByText('Error de red')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull();
  });

  it('con detail.isLoading e imágenes a la vez solo muestra el indicador de carga', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ isLoading: true, images: [buildCreatedIncidentImage(1)] })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByLabelText('Cargando fotos')).toBeOnTheScreen();
    expect(screen.queryByTestId('incident-photo-viewer')).not.toBeOnTheScreen();
  });

  it('con detail.errorMessage e imágenes a la vez muestra el error y no el visor', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({
          errorMessage: 'Error de red',
          images: [buildCreatedIncidentImage(1), buildCreatedIncidentImage(2)],
        })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Error de red')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeOnTheScreen();
    expect(screen.queryByTestId('incident-photo-viewer')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText('Cargando fotos')).toBeNull();
  });

  it('con detail.errorMessage e images vacío no muestra "Sin imágenes"', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ errorMessage: 'Error de red', images: [] })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Error de red')).toBeOnTheScreen();
    expect(screen.queryByText('Sin imágenes')).not.toBeOnTheScreen();
  });

  it('con backendFallbackNotice muestra el aviso', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ backendFallbackNotice: 'Mostrando datos del mock.' })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Mostrando datos del mock.')).toBeOnTheScreen();
  });

  it('con backendFallbackNotice null no muestra ningún aviso', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ backendFallbackNotice: null })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.queryByText('Mostrando datos del mock.')).not.toBeOnTheScreen();
  });

  it('el aviso de fallback se muestra también mientras se cargan las fotos', async () => {
    await render(
      <IncidentMapSheet
        incident={buildMapIncident()}
        detail={buildDetail({ isLoading: true, backendFallbackNotice: 'Mostrando datos del mock.' })}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByLabelText('Cargando fotos')).toBeOnTheScreen();
    expect(screen.getByText('Mostrando datos del mock.')).toBeOnTheScreen();
  });

  it('la tarjeta lleva el borde del color de su categoría y la categoría en un badge sobre el borde', async () => {
    const incident = buildMapIncident();
    await render(<IncidentMapSheet incident={incident} detail={buildDetail()} onClose={jest.fn()} />);

    expect(
      StyleSheet.flatten(screen.getByTestId('incident-map-sheet-card').props.style).borderColor,
    ).toBe(getCategoryColor(incident.category));
    expect(screen.getByTestId('category-frame-badge')).toBeOnTheScreen();
    expect(screen.getByText('Ver detalle')).toBeOnTheScreen();
    expect(screen.queryByText('✕')).not.toBeOnTheScreen();
  });

  it('muestra la fecha relativa de la incidencia', async () => {
    const createdToday = new Date().toISOString();
    await render(
      <IncidentMapSheet
        incident={buildMapIncident({ createdAt: createdToday })}
        detail={buildDetail()}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('· hoy')).toBeOnTheScreen();
    // El estado va como texto, sin pastilla
    expect(screen.getByTestId('incident-status-text')).toBeOnTheScreen();
  });

  it.each([
    ['con fotos', [buildCreatedIncidentImage(1)]],
    ['sin fotos', []],
  ])(
    '%s, el botón de cerrar va sobre el borde en la esquina superior derecha, del color de la categoría',
    async (_caseName, images) => {
      await render(
        <IncidentMapSheet
          incident={buildMapIncident()}
          detail={buildDetail({ images })}
          onClose={jest.fn()}
        />,
      );

      const accessory = screen.getByTestId('category-frame-accessory');
      const closeButton = within(accessory).getByRole('button', { name: 'Cerrar' });
      expect(accessory).toHaveProp('className', expect.stringContaining('right-4 top-0'));
      expect(StyleSheet.flatten(closeButton.props.style).backgroundColor).toBe(
        getCategoryColor(buildMapIncident().category),
      );
      // Solo hay un botón de cerrar
      expect(screen.getAllByRole('button', { name: 'Cerrar' })).toHaveLength(1);
    },
  );

  it('sin fotos, el botón de cerrar no queda dentro de «Sin imágenes»', async () => {
    await render(
      <IncidentMapSheet incident={buildMapIncident()} detail={buildDetail()} onClose={jest.fn()} />,
    );

    const noImagesBox = screen.getByTestId('incident-map-sheet-no-images');
    expect(within(noImagesBox).queryByRole('button', { name: 'Cerrar' })).toBeNull();
  });

  it('ajusta su tamaño con una transición de layout (sin saltos al cargar las fotos)', async () => {
    await render(
      <IncidentMapSheet incident={buildMapIncident()} detail={buildDetail()} onClose={jest.fn()} />,
    );

    expect(screen.getByTestId('incident-map-sheet').props.layout).toBeDefined();
  });
});

