/// <reference types="jest" />
import { StyleSheet, Text } from 'react-native';

import { render, screen } from '@testing-library/react-native';

import { ThemedView } from '@/components/themed-view';

const TEST_ID = 'themed-view';

// En Jest NativeWind no resuelve las clases: el `className` llega tal cual a la View nativa.
function getClassName(): string {
  return screen.getByTestId(TEST_ID).props.className as string;
}

describe('ThemedView', () => {
  it('renderiza los children pasados por props', async () => {
    await render(
      <ThemedView>
        <Text>Contenido</Text>
      </ThemedView>,
    );

    expect(screen.getByText('Contenido')).toBeOnTheScreen();
  });

  it('por defecto usa el fondo de pantalla del tema', async () => {
    await render(<ThemedView testID={TEST_ID} />);

    expect(getClassName()).toBe('bg-background');
  });

  it.each([
    ['backgroundElement', 'bg-element'],
    ['backgroundSelected', 'bg-selected'],
    ['surface', 'bg-surface'],
  ] as const)('con type="%s" aplica la clase %s', async (type, expectedClass) => {
    await render(<ThemedView testID={TEST_ID} type={type} />);

    expect(getClassName()).toBe(expectedClass);
  });

  it('añade el className del consumidor tras la clase de fondo', async () => {
    await render(<ThemedView testID={TEST_ID} className="flex-1" />);

    expect(getClassName()).toBe('bg-background flex-1');
  });

  it('respeta el style del consumidor', async () => {
    await render(<ThemedView testID={TEST_ID} style={{ padding: 10 }} />);

    expect(StyleSheet.flatten(screen.getByTestId(TEST_ID).props.style).padding).toBe(10);
  });
});
