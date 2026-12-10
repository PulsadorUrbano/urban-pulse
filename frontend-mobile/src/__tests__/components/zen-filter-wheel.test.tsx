/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import {
  ZEN_WHEEL_IDLE_LABEL,
  ZEN_WHEEL_OPTIONS,
  ZEN_WHEEL_RADIUS,
  ZenFilterWheel,
} from '@/components/zen-filter-wheel';
import type { ZenWheelOption } from '@/types/zen-mode';

// `react-native-reanimated` arrastra `react-native-worklets`, sin módulo nativo en Jest.
jest.mock('react-native-reanimated', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  const AnimatedView = (props: Record<string, unknown> & { children?: React.ReactNode }) =>
    mockReact.createElement(MockView, props, props.children);
  const fadeBuilder = { duration: () => fadeBuilder };

  return {
    __esModule: true,
    default: { View: AnimatedView },
    FadeIn: fadeBuilder,
    FadeOut: fadeBuilder,
  };
});

// La rueda está oculta a VoiceOver (usa las acciones del circulito): se buscan los ocultos.
const hidden = { includeHiddenElements: true };

// Centro del circulito de ejemplo, medido desde la derecha y desde abajo.
const ANCHOR_RIGHT = 40;
const ANCHOR_BOTTOM = 180;

async function renderWheel(highlightedOption: ZenWheelOption | null) {
  await render(
    <ZenFilterWheel
      highlightedOption={highlightedOption}
      anchorRight={ANCHOR_RIGHT}
      anchorBottom={ANCHOR_BOTTOM}
    />,
  );
}

describe('ZenFilterWheel', () => {
  it('se ancla en el centro del circulito', async () => {
    await renderWheel(null);

    expect(StyleSheet.flatten(screen.getByTestId('zen-filter-wheel-anchor', hidden).props.style)).toEqual(
      expect.objectContaining({ right: ANCHOR_RIGHT, bottom: ANCHOR_BOTTOM }),
    );
  });

  it('coloca las opciones en abanico: categoría encima y salir a la izquierda del circulito', async () => {
    await renderWheel(null);

    const positionOf = (option: ZenWheelOption) =>
      StyleSheet.flatten(screen.getByTestId(`zen-wheel-option-${option}`, hidden).props.style);
    const categoryPosition = positionOf('category');
    const exitPosition = positionOf('exit');

    // Categoría: centrada en horizontal sobre el circulito, a ZEN_WHEEL_RADIUS por encima
    expect(categoryPosition.left + categoryPosition.width / 2).toBe(0);
    expect(categoryPosition.top + categoryPosition.height / 2).toBe(-ZEN_WHEEL_RADIUS);
    // Salir: a la misma altura que el circulito, a ZEN_WHEEL_RADIUS a su izquierda
    expect(exitPosition.left + exitPosition.width / 2).toBe(-ZEN_WHEEL_RADIUS);
    expect(exitPosition.top + exitPosition.height / 2).toBe(0);
    // Ninguna opción queda a la derecha del circulito
    for (const config of ZEN_WHEEL_OPTIONS) {
      const position = positionOf(config.option);
      expect(position.left + position.width / 2).toBeLessThanOrEqual(0);
    }
  });

  it('sin opción señalada invita a deslizar', async () => {
    await renderWheel(null);

    expect(screen.getByText(ZEN_WHEEL_IDLE_LABEL, hidden)).toBeOnTheScreen();
  });

  it('la opción señalada se rellena con el color de marca y su nombre aparece en una píldora', async () => {
    await renderWheel('age');

    expect(screen.getByText('Antigüedad', hidden)).toBeOnTheScreen();
    expect(screen.getByTestId('zen-wheel-option-age-circle', hidden)).toHaveProp(
      'className',
      expect.stringContaining('bg-brand'),
    );
    for (const option of ['category', 'clear', 'exit']) {
      expect(screen.getByTestId(`zen-wheel-option-${option}-circle`, hidden)).toHaveProp(
        'className',
        expect.stringContaining('bg-surface'),
      );
    }
  });

  it('el nombre de la opción señalada aparece pegado a ella y no en una posición fija', async () => {
    const labelPositionFor = async (option: ZenWheelOption) => {
      await renderWheel(option);
      return StyleSheet.flatten(
        screen.getByTestId('zen-filter-wheel-label-container', hidden).props.style,
      );
    };
    const optionPositionOf = (option: ZenWheelOption) =>
      StyleSheet.flatten(screen.getByTestId(`zen-wheel-option-${option}`, hidden).props.style);

    // Categoría: el nombre va encima de la opción, centrado con ella
    const categoryLabel = await labelPositionFor('category');
    const categoryOption = optionPositionOf('category');
    expect(categoryLabel.left + categoryLabel.width / 2).toBe(
      categoryOption.left + categoryOption.width / 2,
    );
    expect(categoryLabel.top + categoryLabel.height).toBeLessThan(categoryOption.top);

    // Salir: el nombre va a su izquierda, a la misma altura
    const exitLabel = await labelPositionFor('exit');
    const exitOption = optionPositionOf('exit');
    expect(exitLabel.left + exitLabel.width).toBeLessThan(exitOption.left);
    expect(exitLabel.top + exitLabel.height / 2).toBe(exitOption.top + exitOption.height / 2);

    expect(exitLabel).not.toEqual(categoryLabel);
  });

  it('no recibe toques y está oculta a VoiceOver', async () => {
    await renderWheel(null);

    const wheel = screen.getByTestId('zen-filter-wheel', hidden);
    expect(wheel).toHaveProp('pointerEvents', 'none');
    expect(wheel).toHaveProp('accessibilityElementsHidden', true);
  });
});
