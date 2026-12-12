/// <reference types="jest" />
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { AccessibilityInfo, Animated } from 'react-native';

import { LOCATION_TOGGLE_TRANSITION_MS, LocationToggle } from '@/components/location-toggle';

describe('LocationToggle', () => {
  beforeEach(() => {
    // userEvent.press simula una pulsación con duración; los fake timers la aceleran.
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('con la ubicación activada anuncia "Desactivar ubicación"', async () => {
    await render(<LocationToggle isLocationEnabled onToggle={jest.fn()} />);

    expect(screen.getByLabelText('Desactivar ubicación')).toBeOnTheScreen();
  });

  it('con la ubicación desactivada anuncia "Activar ubicación"', async () => {
    await render(<LocationToggle isLocationEnabled={false} onToggle={jest.fn()} />);

    expect(screen.getByLabelText('Activar ubicación')).toBeOnTheScreen();
  });

  it('al pulsar llama a onToggle una vez', async () => {
    const user = userEvent.setup();
    const onToggle = jest.fn();
    await render(<LocationToggle isLocationEnabled={false} onToggle={onToggle} />);

    await user.press(screen.getByLabelText('Activar ubicación'));

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('deshabilitado expone accessibilityState.disabled y no llama a onToggle', async () => {
    const user = userEvent.setup();
    const onToggle = jest.fn();
    await render(<LocationToggle isLocationEnabled={false} onToggle={onToggle} disabled />);

    const button = screen.getByLabelText('Activar ubicación');
    expect(button.props.accessibilityState.disabled).toBe(true);
    expect(button).toBeDisabled();

    await user.press(button);

    expect(onToggle).not.toHaveBeenCalled();
  });

  it('activada muestra la capa de marca sin animar al montar; apagada parte del fondo neutro', async () => {
    const { rerender } = await render(<LocationToggle isLocationEnabled onToggle={jest.fn()} />);
    expect(screen.getByRole('switch')).toHaveProp('className', expect.stringContaining('bg-element'));
    expect(screen.getByTestId('location-toggle-enabled-layer')).toHaveStyle({ opacity: 1 });

    await rerender(<LocationToggle isLocationEnabled={false} onToggle={jest.fn()} />);
    await render(<LocationToggle isLocationEnabled={false} onToggle={jest.fn()} />);
    // Montado ya apagado: la capa de marca está oculta desde el principio
    expect(screen.getByTestId('location-toggle-enabled-layer')).toHaveStyle({ opacity: 0 });
  });

  it('al apagarla, lanza una transición hacia el estado apagado', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    // Con el driver nativo, Jest no refleja los valores animados en las props:
    // se comprueba que se lanza la transición con el destino y la duración correctos.
    const timingSpy = jest.spyOn(Animated, 'timing');
    const { rerender } = await render(<LocationToggle isLocationEnabled onToggle={jest.fn()} />);
    expect(timingSpy).not.toHaveBeenCalled();

    await rerender(<LocationToggle isLocationEnabled={false} onToggle={jest.fn()} />);
    await act(async () => {});

    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0, duration: LOCATION_TOGGLE_TRANSITION_MS }),
    );
  });

  it('con «reducir movimiento» el cambio es inmediato', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { rerender } = await render(
      <LocationToggle isLocationEnabled={false} onToggle={jest.fn()} />,
    );

    await rerender(<LocationToggle isLocationEnabled onToggle={jest.fn()} />);
    await act(async () => {});
    expect(screen.getByTestId('location-toggle-enabled-layer')).toHaveStyle({ opacity: 1 });
  });

  it('la línea que tacha el icono es fina (2 px)', async () => {
    await render(<LocationToggle isLocationEnabled={false} onToggle={jest.fn()} />);

    const strikeLine = screen.getByTestId('location-toggle-strike').children[0];
    expect(strikeLine).toHaveProp('className', expect.stringContaining('h-[2px]'));
  });
});
