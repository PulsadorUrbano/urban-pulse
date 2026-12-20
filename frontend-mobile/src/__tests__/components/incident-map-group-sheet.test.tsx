/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { IncidentMapGroupSheet } from '@/components/incident-map-group-sheet';
import type { MapIncident } from '@/types/incident-map';
import { getCategoryColor } from '@/utils/map/category-colors';

// `Animated.View` de reanimated arrastra un módulo nativo que no existe en Jest:
// se sustituye por un `View` que reenvía props (mismo mock que incident-map-sheet.test.tsx).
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

// `expo-image` no es accesible para RNTL: se sustituye por un `View` host que
// reenvía props (mismo mock que incident-photo-viewer.test.tsx).
jest.mock('expo-image', () => {
  const mockReact = jest.requireActual<typeof React>('react');

  return {
    Image: (props: Record<string, unknown>) =>
      mockReact.createElement('View', { ...props, accessible: true }),
  };
});

jest.mock('react-native-safe-area-context', () => {
  const safeAreaContext = jest.requireActual(
    'react-native-safe-area-context',
  ) as Record<string, unknown>;

  return {
    ...safeAreaContext,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

function buildMapIncident(overrides: Partial<MapIncident> & { id: string }): MapIncident {
  return {
    title: `Incidencia ${overrides.id}`,
    status: 'reported',
    category: 'Alumbrado',
    categoryId: 'category-lighting',
    latitude: 36.7213,
    longitude: -4.4214,
    createdAt: '2026-12-04T10:00:00.000Z',
    ...overrides,
  };
}

const incidentGroup = [
  buildMapIncident({ id: 'a', title: 'Farola fundida' }),
  buildMapIncident({ id: 'b', title: 'Bache profundo', category: null, categoryId: null }),
];

async function renderGroupSheet(overrides: Partial<React.ComponentProps<typeof IncidentMapGroupSheet>> = {}) {
  const props: React.ComponentProps<typeof IncidentMapGroupSheet> = {
    incidents: incidentGroup,
    thumbnailUrlById: {},
    isLoadingThumbnails: false,
    onSelectIncident: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
  await render(<IncidentMapGroupSheet {...props} />);
  return { props };
}

describe('IncidentMapGroupSheet', () => {
  it('sin grupo no pinta nada', async () => {
    await renderGroupSheet({ incidents: null });

    expect(screen.queryByTestId('incident-map-group-sheet')).toBeNull();
  });

  it('muestra cuántas incidencias hay y el título y la categoría de cada una', async () => {
    await renderGroupSheet();

    expect(screen.getByText('2 incidencias en este punto')).toBeOnTheScreen();
    expect(screen.getByText('Farola fundida')).toBeOnTheScreen();
    expect(screen.getByText('Alumbrado')).toBeOnTheScreen();
    expect(screen.getByText('Bache profundo')).toBeOnTheScreen();
    expect(screen.getByText('Sin categoría')).toBeOnTheScreen();
  });

  it('muestra la miniatura solo de las incidencias que tienen foto', async () => {
    await renderGroupSheet({
      thumbnailUrlById: { a: 'https://picsum.photos/seed/a/200', b: null },
    });

    const thumbnail = screen.getByLabelText('Foto de Farola fundida');
    expect(thumbnail).toHaveProp('source', { uri: 'https://picsum.photos/seed/a/200' });
    expect(screen.queryByLabelText('Foto de Bache profundo')).toBeNull();
  });

  it('mientras cargan las miniaturas muestra un indicador por fila', async () => {
    await renderGroupSheet({ isLoadingThumbnails: true });

    expect(screen.getAllByLabelText('Cargando foto')).toHaveLength(2);
  });

  it('al pulsar una fila llama a onSelectIncident con esa incidencia', async () => {
    const { props } = await renderGroupSheet();

    fireEvent.press(screen.getByLabelText('Abrir Bache profundo'));

    expect(props.onSelectIncident).toHaveBeenCalledWith(incidentGroup[1]);
  });

  it('el botón de cerrar llama a onClose', async () => {
    const { props } = await renderGroupSheet();

    fireEvent.press(screen.getByLabelText('Cerrar'));

    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('cada fila lleva el borde de su categoría con el nombre cortando el borde', async () => {
    await renderGroupSheet();

    const rows = screen.getAllByTestId('incident-map-group-row');
    expect(rows).toHaveLength(incidentGroup.length);
    rows.forEach((row, index) => {
      expect(StyleSheet.flatten(row.props.style).borderColor).toBe(
        getCategoryColor(incidentGroup[index].category),
      );
    });
    expect(screen.getAllByTestId('category-frame-legend')).toHaveLength(incidentGroup.length);
  });

  it('sin miniatura muestra el icono de la categoría en su color clarito', async () => {
    await renderGroupSheet({ thumbnailUrlById: {} });

    expect(screen.getAllByTestId('incident-map-group-row-icon')).toHaveLength(incidentGroup.length);
  });
});
