/// <reference types="jest" />
import { StyleSheet } from 'react-native';

import { render, screen } from '@testing-library/react-native';

import { TEXT_COLOR_CLASSES, TEXT_TYPE_CLASSES, ThemedText } from '@/components/themed-text';
import { Fonts } from '@/constants/theme';

const TEST_ID = 'themed-text';

// En Jest NativeWind no resuelve las clases: el `className` llega tal cual al Text nativo.
function getClassName(): string {
  return screen.getByTestId(TEST_ID).props.className as string;
}

function getFlattenedStyle() {
  return StyleSheet.flatten(screen.getByTestId(TEST_ID).props.style) ?? {};
}

describe('ThemedText', () => {
  it('renderiza el texto pasado como children', async () => {
    await render(<ThemedText>Hola mundo</ThemedText>);

    expect(screen.getByText('Hola mundo')).toBeOnTheScreen();
  });

  it('por defecto usa la tipografía "default" y el color de texto principal', async () => {
    await render(<ThemedText testID={TEST_ID}>Hola</ThemedText>);

    expect(getClassName()).toContain(TEXT_TYPE_CLASSES.default);
    expect(getClassName()).toContain('text-foreground');
  });

  it.each([
    ['textSecondary', 'text-muted'],
    ['error', 'text-danger'],
    ['brand', 'text-brand'],
    ['brandForeground', 'text-brand-foreground'],
  ] as const)('con themeColor="%s" aplica la clase %s', async (themeColor, expectedClass) => {
    await render(
      <ThemedText testID={TEST_ID} themeColor={themeColor}>
        Hola
      </ThemedText>,
    );

    expect(getClassName()).toContain(expectedClass);
    expect(TEXT_COLOR_CLASSES[themeColor]).toBe(expectedClass);
  });

  it.each(Object.keys(TEXT_TYPE_CLASSES) as (keyof typeof TEXT_TYPE_CLASSES)[])(
    'con type="%s" aplica sus clases de tipografía',
    async (type) => {
      await render(
        <ThemedText testID={TEST_ID} type={type}>
          Hola
        </ThemedText>,
      );

      expect(getClassName()).toContain(TEXT_TYPE_CLASSES[type]);
    },
  );

  it('con type="serifTitle" mantiene la fuente serif del saludo', async () => {
    await render(
      <ThemedText testID={TEST_ID} type="serifTitle">
        Hola
      </ThemedText>,
    );

    expect(getFlattenedStyle().fontFamily).toBe(Fonts.serif);
  });

  it('añade el className del consumidor tras las clases propias', async () => {
    await render(
      <ThemedText testID={TEST_ID} className="text-center">
        Hola
      </ThemedText>,
    );

    expect(getClassName().endsWith(' text-center')).toBe(true);
  });

  it('respeta el style del consumidor', async () => {
    await render(
      <ThemedText testID={TEST_ID} style={{ marginTop: 10 }}>
        Hola
      </ThemedText>,
    );

    expect(getFlattenedStyle().marginTop).toBe(10);
  });
});
