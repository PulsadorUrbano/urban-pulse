/// <reference types="jest" />
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { SheetCloseButton } from '@/components/sheet-close-button';

describe('SheetCloseButton', () => {
  it('es un botón redondo «Cerrar» que llama a onPress', async () => {
    const user = userEvent.setup();
    const onPress = jest.fn();
    await render(<SheetCloseButton onPress={onPress} />);

    const closeButton = screen.getByRole('button', { name: 'Cerrar' });
    expect(closeButton).toHaveProp('className', expect.stringContaining('bg-element'));

    await user.press(closeButton);

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('la variante badge es pequeña y usa el color recibido de fondo', async () => {
    await render(<SheetCloseButton onPress={jest.fn()} variant="badge" badgeColor="#123456" />);

    const closeButton = screen.getByRole('button', { name: 'Cerrar' });
    expect(closeButton).toHaveProp('className', expect.stringContaining('h-6 w-6'));
    expect(StyleSheet.flatten(closeButton.props.style).backgroundColor).toBe('#123456');
  });
});
