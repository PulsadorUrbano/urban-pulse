/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';
import {
  Easing,
  cancelAnimation,
  useReducedMotion,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { IncidentTrackingCurrentDot } from '@/components/incident-tracking-current-dot';

// `react-native-reanimated` arrastra `react-native-worklets`, cuyo módulo nativo no
// existe en Jest. Se sustituyen las APIs usadas por el componente por versiones simples:
// `useAnimatedStyle` ejecuta la fábrica de estilo en cada render y `withRepeat`/`withTiming`
// son mocks observables para comprobar si el bucle de pulso se lanza o no.
jest.mock('react-native-reanimated', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  const AnimatedView = (props: Record<string, unknown> & { children?: React.ReactNode }) =>
    mockReact.createElement(MockView, props, props.children);

  return {
    __esModule: true,
    default: { View: AnimatedView },
    Easing: {
      out: (easingFn: unknown) => easingFn,
      ease: (progress: number) => progress,
    },
    // Como el hook real, devuelve la misma referencia en cada render.
    useSharedValue: (initialValue: number) =>
      mockReact.useRef({ value: initialValue }).current,
    useAnimatedStyle: (styleFactory: () => unknown) => styleFactory(),
    withRepeat: jest.fn((animation: unknown) => ({ kind: 'repeat', animation })),
    withTiming: jest.fn((toValue: number, config: unknown) => ({
      kind: 'timing',
      toValue,
      config,
    })),
    cancelAnimation: jest.fn(),
    useReducedMotion: jest.fn(() => false),
  };
});

const CURRENT_STATUS_COLOR = '#2563eb';
const OTHER_STATUS_COLOR = '#16a34a';

const DOT_TEST_ID = 'incident-tracking-current-dot';
const HALO_TEST_ID = 'incident-tracking-current-dot-halo';

// El contenedor se marca como oculto a accesibilidad, así que las consultas deben
// incluir elementos ocultos para poder inspeccionar su estilo y sus props.
const HIDDEN_QUERY_OPTIONS = { includeHiddenElements: true } as const;

function getDotElementByTestId(testID: string) {
  return screen.getByTestId(testID, HIDDEN_QUERY_OPTIONS);
}

// El punto relleno no tiene testID propio: es el hijo del contenedor que no lo declara.
function getSolidDotElement() {
  const container = getDotElementByTestId(DOT_TEST_ID);
  const solidDot = container.children.find(
    (child) => typeof child !== 'string' && child.props.testID === undefined,
  );
  if (!solidDot || typeof solidDot === 'string') {
    throw new Error('No se encontró el punto relleno dentro del contenedor');
  }
  return solidDot;
}

const withRepeatMock = withRepeat as unknown as jest.Mock;
const withTimingMock = withTiming as unknown as jest.Mock;
const cancelAnimationMock = cancelAnimation as unknown as jest.Mock;
const useReducedMotionMock = useReducedMotion as unknown as jest.Mock;

async function renderDot(color: string = CURRENT_STATUS_COLOR) {
  return render(<IncidentTrackingCurrentDot color={color} />);
}

describe('IncidentTrackingCurrentDot', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useReducedMotionMock.mockReturnValue(false);
  });

  describe('animación con movimiento normal', () => {
    it('lanza un bucle infinito de pulso con withRepeat(..., -1)', async () => {
      await renderDot();

      expect(withRepeatMock).toHaveBeenCalledTimes(1);
      expect(withRepeatMock).toHaveBeenCalledWith(expect.anything(), -1, false);
    });

    it('anima el progreso con withTiming a 1 durante 1000 ms con la curva out(ease)', async () => {
      await renderDot();

      expect(withTimingMock).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ duration: 1000, easing: Easing.ease }),
      );
    });

    it('envuelve la animación de tiempo dentro del bucle de repetición', async () => {
      await renderDot();

      const timingAnimation = withTimingMock.mock.results[0]?.value;
      expect(withRepeatMock).toHaveBeenCalledWith(timingAnimation, -1, false);
    });

    it('no vuelve a lanzar el bucle en re-renders con la misma preferencia', async () => {
      const { rerender } = await renderDot();

      await rerender(<IncidentTrackingCurrentDot color={CURRENT_STATUS_COLOR} />);

      expect(withRepeatMock).toHaveBeenCalledTimes(1);
    });

    it('no cancela el bucle mientras el componente sigue montado', async () => {
      await renderDot();

      expect(cancelAnimationMock).not.toHaveBeenCalled();
    });
  });

  describe('movimiento reducido', () => {
    beforeEach(() => {
      useReducedMotionMock.mockReturnValue(true);
    });

    it('no lanza el bucle de repetición', async () => {
      await renderDot();

      expect(withRepeatMock).not.toHaveBeenCalled();
      expect(withTimingMock).not.toHaveBeenCalled();
    });

    it('cancela cualquier animación en curso al montar', async () => {
      await renderDot();

      expect(cancelAnimationMock).toHaveBeenCalledTimes(1);
      expect(cancelAnimationMock).toHaveBeenCalledWith(expect.objectContaining({ value: 0 }));
    });

    it('deja el halo estático: opacidad 0.3 y escala 1', async () => {
      await renderDot();

      const halo = StyleSheet.flatten(getDotElementByTestId(HALO_TEST_ID).props.style);
      expect(halo.opacity).toBe(0.3);
      expect(halo.transform).toEqual([{ scale: 1 }]);
    });

    it('cancela el bucle al cambiar de movimiento normal a reducido', async () => {
      useReducedMotionMock.mockReturnValue(false);
      const { rerender } = await renderDot();
      expect(withRepeatMock).toHaveBeenCalledTimes(1);

      useReducedMotionMock.mockReturnValue(true);
      await rerender(<IncidentTrackingCurrentDot color={CURRENT_STATUS_COLOR} />);

      expect(cancelAnimationMock).toHaveBeenCalled();
      expect(withRepeatMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('limpieza al desmontar', () => {
    it('cancela la animación al desmontar el componente', async () => {
      const { unmount } = await renderDot();

      await unmount();

      expect(cancelAnimationMock).toHaveBeenCalledTimes(1);
      expect(cancelAnimationMock).toHaveBeenCalledWith(
        expect.objectContaining({ value: expect.anything() }),
      );
    });

    it('cancela la animación al desmontar con movimiento reducido', async () => {
      useReducedMotionMock.mockReturnValue(true);
      const { unmount } = await renderDot();

      await unmount();

      expect(cancelAnimationMock).toHaveBeenCalled();
    });
  });

  describe('colores', () => {
    it('aplica el color recibido como backgroundColor al punto', async () => {
      await renderDot(CURRENT_STATUS_COLOR);

      const dot = StyleSheet.flatten(getSolidDotElement().props.style);
      expect(dot.backgroundColor).toBe(CURRENT_STATUS_COLOR);
    });

    it('aplica el mismo color como backgroundColor al halo', async () => {
      await renderDot(CURRENT_STATUS_COLOR);

      const halo = StyleSheet.flatten(getDotElementByTestId(HALO_TEST_ID).props.style);
      expect(halo.backgroundColor).toBe(CURRENT_STATUS_COLOR);
    });

    it('actualiza el color del punto y del halo cuando cambia la prop color', async () => {
      const { rerender } = await renderDot(CURRENT_STATUS_COLOR);

      await rerender(<IncidentTrackingCurrentDot color={OTHER_STATUS_COLOR} />);

      const dot = StyleSheet.flatten(getSolidDotElement().props.style);
      const halo = StyleSheet.flatten(getDotElementByTestId(HALO_TEST_ID).props.style);
      expect(dot.backgroundColor).toBe(OTHER_STATUS_COLOR);
      expect(halo.backgroundColor).toBe(OTHER_STATUS_COLOR);
    });
  });

  describe('accesibilidad', () => {
    it('oculta el contenedor a los lectores de pantalla', async () => {
      await renderDot();

      const container = getDotElementByTestId(DOT_TEST_ID);
      expect(container.props.accessibilityElementsHidden).toBe(true);
      expect(container.props.importantForAccessibility).toBe('no-hide-descendants');
    });

    it('no expone texto ni elementos interactivos accesibles', async () => {
      await renderDot();

      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.queryByText(/.+/)).toBeNull();
    });
  });
});
