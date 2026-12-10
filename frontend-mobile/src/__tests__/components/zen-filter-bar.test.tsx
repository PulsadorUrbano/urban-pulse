/// <reference types="jest" />
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import { ZEN_BAR_GESTURE_TEST_ID, ZenFilterBar } from '@/components/zen-filter-bar';
import { buildAgeBarItems, buildCategoryBarItems } from '@/utils/map/zen-filter-bar-items';

// `react-native-reanimated` arrastra `react-native-worklets`, sin módulo nativo en Jest.
jest.mock('react-native-reanimated', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  const AnimatedView = (props: Record<string, unknown> & { children?: React.ReactNode }) =>
    mockReact.createElement(MockView, props, props.children);
  const fadeBuilder = { duration: () => fadeBuilder };

  return {
    __esModule: true,
    default: {
      View: AnimatedView,
      // gesture-handler envuelve sus detectores con este helper al importarse.
      createAnimatedComponent: <T,>(Component: T) => Component,
    },
    isSharedValue: () => false,
    FadeIn: fadeBuilder,
    FadeOut: fadeBuilder,
  };
});

// Cuatro elementos de antigüedad en una barra de 400 dp: 100 dp cada uno.
const BAR_HEIGHT = 400;

async function renderAgeBar(onSelectItem = jest.fn()) {
  await render(
    <GestureHandlerRootView>
      <ZenFilterBar
        items={buildAgeBarItems('all')}
        onSelectItem={onSelectItem}
        accessibilityLabel="Filtrar por antigüedad"
      />
    </GestureHandlerRootView>,
  );
  // En Jest no hay maquetación: se simula el alto de la barra.
  await fireEvent(screen.getByTestId('zen-filter-bar'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 56, height: BAR_HEIGHT } },
  });
  return onSelectItem;
}

describe('ZenFilterBar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('un toque en un elemento lo elige', async () => {
    const onSelectItem = await renderAgeBar();

    await fireEvent.press(screen.getByRole('button', { name: 'Últimos 30 días' }));

    expect(onSelectItem).toHaveBeenCalledWith('30d');
  });

  it('marca el elemento elegido con el color de marca', async () => {
    await renderAgeBar();

    expect(screen.getByRole('button', { name: 'Todas las fechas' })).toHaveProp(
      'accessibilityState',
      { selected: true },
    );
    expect(screen.getByTestId('zen-bar-item-all-circle')).toHaveProp(
      'className',
      expect.stringContaining('bg-brand'),
    );
    expect(screen.getByTestId('zen-bar-item-7d-circle')).toHaveProp(
      'className',
      expect.stringContaining('bg-element'),
    );
  });

  it('las categorías elegidas se tiñen con su color', async () => {
    await render(
      <GestureHandlerRootView>
        <ZenFilterBar
          items={buildCategoryBarItems([{ id: 'category-roads', name: 'Viales' }], ['category-roads'])}
          onSelectItem={jest.fn()}
          accessibilityLabel="Filtrar por categoría"
        />
      </GestureHandlerRootView>,
    );

    expect(screen.getByTestId('zen-bar-item-category-roads-circle').props.style).toEqual(
      expect.objectContaining({ borderColor: expect.any(String), backgroundColor: expect.any(String) }),
    );
    expect(screen.getByRole('button', { name: 'Todas las categorías' })).toHaveProp(
      'accessibilityState',
      { selected: false },
    );
  });

  it('mantener pulsado y deslizar señala el elemento bajo el dedo, con su nombre al lado, y al soltar lo elige', async () => {
    const onSelectItem = await renderAgeBar();
    const barGesture = createGestureController(ZEN_BAR_GESTURE_TEST_ID);

    await act(async () => {
      barGesture.begin({ y: 50 });
      barGesture.activate({ y: 50 });
    });
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Todas las fechas', { includeHiddenElements: true })).toBeOnTheScreen();

    // Tercer elemento (200-300 dp): «Últimos 30 días»
    await act(async () => {
      barGesture.update({ y: 250 });
    });
    expect(screen.getByTestId('zen-filter-bar-label', { includeHiddenElements: true })).toHaveTextContent(
      'Últimos 30 días',
    );
    expect(Haptics.selectionAsync).toHaveBeenCalled();

    await act(async () => {
      barGesture.end({ y: 250 });
    });

    expect(onSelectItem).toHaveBeenCalledWith('30d');
    expect(screen.queryByTestId('zen-filter-bar-label', { includeHiddenElements: true })).toBeNull();
  });

  it('soltar fuera de la barra o cancelar el gesto no elige nada', async () => {
    const onSelectItem = await renderAgeBar();
    const barGesture = createGestureController(ZEN_BAR_GESTURE_TEST_ID);

    await act(async () => {
      barGesture.begin({ y: 50 });
      barGesture.activate({ y: 50 });
      barGesture.update({ y: BAR_HEIGHT + 40 });
      barGesture.end({ y: BAR_HEIGHT + 40 });
    });
    await act(async () => {
      barGesture.begin({ y: 50 });
      barGesture.activate({ y: 50 });
      barGesture.cancel({ y: 50 });
    });

    expect(onSelectItem).not.toHaveBeenCalled();
  });

  it('el toque que llega al soltar tras el gesto no vuelve a elegir', async () => {
    const onSelectItem = await renderAgeBar();
    const barGesture = createGestureController(ZEN_BAR_GESTURE_TEST_ID);

    await act(async () => {
      barGesture.begin({ y: 150 });
      barGesture.activate({ y: 150 });
      barGesture.end({ y: 150 });
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Últimos 7 días' }));

    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith('7d');
  });
});
