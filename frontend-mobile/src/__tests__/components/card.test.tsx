/// <reference types="jest" />
import { Text } from 'react-native';

import { render, screen } from '@testing-library/react-native';

import { Card } from '@/components/card';

const TEST_ID = 'card';

describe('Card', () => {
  it('renderiza sus children', async () => {
    await render(
      <Card>
        <Text>Contenido</Text>
      </Card>,
    );

    expect(screen.getByText('Contenido')).toBeOnTheScreen();
  });

  it('usa la superficie del tema, esquinas de tarjeta y sombra suave', async () => {
    await render(<Card testID={TEST_ID} />);

    const className = screen.getByTestId(TEST_ID).props.className as string;
    expect(className).toContain('bg-surface');
    expect(className).toContain('rounded-card');
    expect(className).toContain('shadow-md');
  });

  it('añade el className del consumidor', async () => {
    await render(<Card testID={TEST_ID} className="gap-4" />);

    expect(screen.getByTestId(TEST_ID).props.className).toContain(' gap-4');
  });
});
