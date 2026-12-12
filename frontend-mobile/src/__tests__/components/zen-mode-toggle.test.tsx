/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ZenModeToggle } from '@/components/zen-mode-toggle';

describe('ZenModeToggle', () => {
  it('apagado usa la superficie y anuncia el interruptor sin marcar', async () => {
    await render(<ZenModeToggle isZenModeEnabled={false} onToggle={jest.fn()} />);

    const zenToggle = screen.getByRole('switch', { name: 'Modo zen' });
    expect(zenToggle).toHaveProp('className', expect.stringContaining('bg-surface'));
    expect(zenToggle).toHaveProp('accessibilityState', { checked: false });
  });

  it('encendido usa el color de marca', async () => {
    await render(<ZenModeToggle isZenModeEnabled onToggle={jest.fn()} />);

    const zenToggle = screen.getByRole('switch', { name: 'Modo zen' });
    expect(zenToggle).toHaveProp('className', expect.stringContaining('bg-brand'));
    expect(zenToggle).toHaveProp('accessibilityState', { checked: true });
  });

  it('al pulsarlo llama a onToggle una vez', async () => {
    const onToggle = jest.fn();
    await render(<ZenModeToggle isZenModeEnabled={false} onToggle={onToggle} />);

    fireEvent.press(screen.getByRole('switch', { name: 'Modo zen' }));

    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
