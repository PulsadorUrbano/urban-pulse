/// <reference types="jest" />
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';

import {
  ZEN_FILTER_TRIGGER_SIZE,
  ZEN_TRIGGER_HINT_DURATION_MS,
  ZEN_TRIGGER_HINT_TEXT,
  ZEN_WHEEL_ACCESSIBILITY_ACTIONS,
  ZEN_WHEEL_GESTURE_TEST_ID,
  ZenFilterTrigger,
} from '@/components/zen-filter-trigger';

// `react-native-reanimated` arrastra `react-native-worklets`, sin módulo nativo en Jest:
// `Animated.View` reenvía props y las animaciones son builders encadenables.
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
    // gesture-handler pregunta si los callbacks son valores compartidos: aquí nunca.
    isSharedValue: () => false,
    FadeIn: fadeBuilder,
    FadeOut: fadeBuilder,
  };
});

// Como en la app, los gestos necesitan la raíz de gesture-handler por encima.
function renderInGestureRoot(element: React.ReactElement) {
  return render(<GestureHandlerRootView>{element}</GestureHandlerRootView>);
}

describe('ZenFilterTrigger', () => {
  it('es un círculo de marca con las cuatro acciones de accesibilidad de la rueda', async () => {
    await renderInGestureRoot(<ZenFilterTrigger onSelectOption={jest.fn()} onWheelStateChange={jest.fn()} />);

    const trigger = screen.getByRole('button', { name: 'Filtros del mapa' });
    expect(trigger).toHaveProp('className', expect.stringContaining('rounded-full bg-brand'));
    // Mismo tamaño que el botón de mi ubicación (h-12 w-12 = 48 dp)
    expect(trigger).toHaveProp('className', expect.stringContaining('h-12 w-12'));
    expect(ZEN_FILTER_TRIGGER_SIZE).toBe(48);
    expect(trigger.props.accessibilityActions.map((action: { label: string }) => action.label)).toEqual([
      'Filtrar por categoría',
      'Filtrar por antigüedad',
      'Limpiar filtros',
      'Salir del modo zen',
    ]);
  });

  it.each(ZEN_WHEEL_ACCESSIBILITY_ACTIONS.map((action) => [action.label, action.name]))(
    'la acción «%s» elige la opción %p',
    async (_label, optionName) => {
      const onSelectOption = jest.fn();
      await renderInGestureRoot(<ZenFilterTrigger onSelectOption={onSelectOption} onWheelStateChange={jest.fn()} />);

      await fireEvent(screen.getByTestId('zen-filter-trigger'), 'accessibilityAction', {
        nativeEvent: { actionName: optionName },
      });

      expect(onSelectOption).toHaveBeenCalledWith(optionName);
    },
  );

  it('una acción desconocida no elige nada', async () => {
    const onSelectOption = jest.fn();
    await renderInGestureRoot(<ZenFilterTrigger onSelectOption={onSelectOption} onWheelStateChange={jest.fn()} />);

    await fireEvent(screen.getByTestId('zen-filter-trigger'), 'accessibilityAction', {
      nativeEvent: { actionName: 'activate' },
    });

    expect(onSelectOption).not.toHaveBeenCalled();
  });

  describe('pista al tocar', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    it('un toque muestra «Mantén pulsado para filtrar», lo anuncia y no elige ninguna opción', async () => {
      const announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
      const onSelectOption = jest.fn();
      await renderInGestureRoot(<ZenFilterTrigger onSelectOption={onSelectOption} onWheelStateChange={jest.fn()} />);
      expect(screen.queryByTestId('zen-filter-trigger-hint')).toBeNull();

      await fireEvent.press(screen.getByTestId('zen-filter-trigger'));

      expect(
        screen.getByText(ZEN_TRIGGER_HINT_TEXT, { includeHiddenElements: true }),
      ).toBeOnTheScreen();
      expect(announceSpy).toHaveBeenCalledWith(ZEN_TRIGGER_HINT_TEXT);
      expect(onSelectOption).not.toHaveBeenCalled();
    });

    it('la pista desaparece sola pasados unos segundos', async () => {
      await renderInGestureRoot(<ZenFilterTrigger onSelectOption={jest.fn()} onWheelStateChange={jest.fn()} />);

      await fireEvent.press(screen.getByTestId('zen-filter-trigger'));
      await act(async () => {
        jest.advanceTimersByTime(ZEN_TRIGGER_HINT_DURATION_MS);
      });

      expect(screen.queryByTestId('zen-filter-trigger-hint', { includeHiddenElements: true })).toBeNull();
    });
  });

  describe('rueda (mantener, deslizar y soltar)', () => {
    async function renderWithWheel() {
      const onSelectOption = jest.fn();
      const onWheelStateChange = jest.fn();
      await renderInGestureRoot(
        <ZenFilterTrigger onSelectOption={onSelectOption} onWheelStateChange={onWheelStateChange} />,
      );
      const wheelGesture = createGestureController(ZEN_WHEEL_GESTURE_TEST_ID);
      return { onSelectOption, onWheelStateChange, wheelGesture };
    }

    afterEach(() => {
      jest.clearAllMocks();
    });

    it('al activarse abre la rueda sin opción señalada y vibra', async () => {
      const { onWheelStateChange, wheelGesture } = await renderWithWheel();

      await act(async () => {
        wheelGesture.begin();
        wheelGesture.activate();
      });

      expect(onWheelStateChange).toHaveBeenLastCalledWith({ isOpen: true, highlightedOption: null });
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    });

    it('deslizar hacia arriba señala Categoría, vibra y al soltar la elige y cierra la rueda', async () => {
      const { onSelectOption, onWheelStateChange, wheelGesture } = await renderWithWheel();

      await act(async () => {
        wheelGesture.begin();
        wheelGesture.activate();
        wheelGesture.update({ translationX: 0, translationY: -70 });
      });

      expect(onWheelStateChange).toHaveBeenLastCalledWith({
        isOpen: true,
        highlightedOption: 'category',
      });
      expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);

      await act(async () => {
        wheelGesture.end({ translationX: 0, translationY: -70 });
      });

      expect(onSelectOption).toHaveBeenCalledWith('category');
      expect(onWheelStateChange).toHaveBeenLastCalledWith({ isOpen: false, highlightedOption: null });
    });

    it('moverse dentro de la misma opción no vuelve a vibrar', async () => {
      const { wheelGesture } = await renderWithWheel();

      await act(async () => {
        wheelGesture.begin();
        wheelGesture.activate();
        wheelGesture.update({ translationX: -70, translationY: 0 });
        wheelGesture.update({ translationX: -90, translationY: -10 });
      });

      expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    });

    it('soltar en la zona muerta cierra la rueda sin elegir nada', async () => {
      const { onSelectOption, onWheelStateChange, wheelGesture } = await renderWithWheel();

      await act(async () => {
        wheelGesture.begin();
        wheelGesture.activate();
        wheelGesture.update({ translationX: -70, translationY: 0 });
        wheelGesture.update({ translationX: 5, translationY: 5 });
        wheelGesture.end({ translationX: 5, translationY: 5 });
      });

      expect(onSelectOption).not.toHaveBeenCalled();
      expect(onWheelStateChange).toHaveBeenLastCalledWith({ isOpen: false, highlightedOption: null });
    });

    it('deslizar hacia la derecha (fuera del abanico) no señala nada', async () => {
      const { onSelectOption, onWheelStateChange, wheelGesture } = await renderWithWheel();

      await act(async () => {
        wheelGesture.begin();
        wheelGesture.activate();
        wheelGesture.update({ translationX: 80, translationY: 0 });
        wheelGesture.end({ translationX: 80, translationY: 0 });
      });

      expect(onWheelStateChange).not.toHaveBeenCalledWith(
        expect.objectContaining({ highlightedOption: 'exit' }),
      );
      expect(onSelectOption).not.toHaveBeenCalled();
    });

    it('si el gesto se cancela no elige nada', async () => {
      const { onSelectOption, wheelGesture } = await renderWithWheel();

      await act(async () => {
        wheelGesture.begin();
        wheelGesture.activate();
        wheelGesture.update({ translationX: 0, translationY: -70 });
        wheelGesture.cancel();
      });

      expect(onSelectOption).not.toHaveBeenCalled();
    });
  });
});

