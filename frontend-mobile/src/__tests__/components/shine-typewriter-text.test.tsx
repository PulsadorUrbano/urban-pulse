/// <reference types="jest" />
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { useReducedMotion, withRepeat } from 'react-native-reanimated';

import { ShineTypewriterText } from '@/components/shine-typewriter-text';

// `react-native-reanimated` arrastra `react-native-worklets`, cuyo módulo nativo no
// existe en Jest: se sustituyen las APIs usadas por versiones simples y observables.
jest.mock('react-native-reanimated', () => {
  const mockReact = jest.requireActual<typeof import('react')>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  const AnimatedView = (props: Record<string, unknown> & { children?: ReactNode }) =>
    mockReact.createElement(MockView, props, props.children);

  return {
    __esModule: true,
    default: { View: AnimatedView },
    Easing: { inOut: (easingFn: unknown) => easingFn, ease: (progress: number) => progress },
    useSharedValue: (initialValue: number) => ({ value: initialValue }),
    useAnimatedStyle: (styleFactory: () => unknown) => styleFactory(),
    withRepeat: jest.fn((animation: unknown) => animation),
    withSequence: (...animations: unknown[]) => animations[0],
    withDelay: (_delayMs: number, animation: unknown) => animation,
    withTiming: (toValue: number) => toValue,
    cancelAnimation: jest.fn(),
    useReducedMotion: jest.fn(() => false),
  };
});

// `MaskedView` es un componente nativo: en Jest se sustituye por una View que pinta
// la máscara y los hijos, para poder comprobar que se monta la capa de brillo.
jest.mock('@react-native-masked-view/masked-view', () => {
  const mockReact = jest.requireActual<typeof import('react')>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  function MockMaskedView({
    maskElement,
    children,
    ...rest
  }: Record<string, unknown> & { maskElement: ReactNode; children?: ReactNode }) {
    return mockReact.createElement(MockView, rest, maskElement, children);
  }

  return { __esModule: true, default: MockMaskedView };
});

const mockedUseReducedMotion = jest.mocked(useReducedMotion);
const TITLE = 'UrbanPulse';
const SPEED_MS = 10;

// Escribe el título entero y simula el layout para que el brillo conozca su ancho.
async function finishTypingAndLayout(): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(SPEED_MS * TITLE.length);
  });
  await fireEvent(screen.getByTestId('shine-container'), 'layout', {
    nativeEvent: { layout: { width: 200, height: 52, x: 0, y: 0 } },
  });
}

describe('ShineTypewriterText', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockedUseReducedMotion.mockReturnValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it('escribe el texto con el efecto typewriter', async () => {
    await render(<ShineTypewriterText text={TITLE} speedMs={SPEED_MS} />);

    await act(async () => {
      jest.advanceTimersByTime(SPEED_MS * TITLE.length);
    });

    expect(screen.getByText(TITLE)).toBeOnTheScreen();
  });

  it('no muestra el brillo mientras se escribe', async () => {
    await render(<ShineTypewriterText text={TITLE} speedMs={SPEED_MS} />);

    expect(screen.queryByTestId('shine-overlay')).not.toBeOnTheScreen();
  });

  it('al terminar de escribir lanza el brillo en bucle', async () => {
    await render(<ShineTypewriterText text={TITLE} speedMs={SPEED_MS} />);

    await finishTypingAndLayout();

    expect(screen.getByTestId('shine-overlay', { includeHiddenElements: true })).toBeOnTheScreen();
    // Bucle infinito (-1) sin invertir la dirección.
    expect(withRepeat).toHaveBeenCalledWith(expect.anything(), -1, false);
  });

  it('con «reducir movimiento» no muestra ni anima el brillo', async () => {
    mockedUseReducedMotion.mockReturnValue(true);
    await render(<ShineTypewriterText text={TITLE} speedMs={SPEED_MS} />);

    await finishTypingAndLayout();

    expect(
      screen.queryByTestId('shine-overlay', { includeHiddenElements: true }),
    ).not.toBeOnTheScreen();
    expect(withRepeat).not.toHaveBeenCalled();
  });
});
