/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { CategoryFrame } from '@/components/category-frame';
import { getCategoryColor, NEUTRAL_CATEGORY_COLOR } from '@/utils/map/category-colors';

describe('CategoryFrame', () => {
  it('con leyenda de texto pinta el borde y el nombre en el color de la categoría', async () => {
    await render(
      <CategoryFrame testID="frame" categoryName="Transporte" legend="text">
        <Text>Contenido</Text>
      </CategoryFrame>,
    );

    const color = getCategoryColor('Transporte');
    expect(StyleSheet.flatten(screen.getByTestId('frame').props.style).borderColor).toBe(color);
    expect(StyleSheet.flatten(screen.getByText('Transporte').props.style).color).toBe(color);
    // El fondo de la leyenda «corta» el borde
    expect(screen.getByTestId('category-frame-legend')).toHaveProp(
      'className',
      expect.stringContaining('bg-surface'),
    );
    expect(screen.getByText('Contenido')).toBeOnTheScreen();
  });

  it('con leyenda en badge usa una píldora del color de la categoría', async () => {
    await render(
      <CategoryFrame categoryName="Transporte" legend="badge">
        <Text>Contenido</Text>
      </CategoryFrame>,
    );

    expect(
      StyleSheet.flatten(screen.getByTestId('category-frame-badge').props.style).backgroundColor,
    ).toBe(getCategoryColor('Transporte'));
    expect(screen.getByLabelText('Categoría Transporte')).toBeOnTheScreen();
  });

  it('sin categoría usa el gris neutro y «Sin categoría»', async () => {
    await render(
      <CategoryFrame testID="frame" categoryName={null} legend="text">
        <Text>Contenido</Text>
      </CategoryFrame>,
    );

    expect(StyleSheet.flatten(screen.getByTestId('frame').props.style).borderColor).toBe(
      NEUTRAL_CATEGORY_COLOR,
    );
    expect(screen.getByText('Sin categoría')).toBeOnTheScreen();
  });

  it('topRightAccessory se monta en la esquina superior derecha; sin él no se renderiza', async () => {
    await render(
      <CategoryFrame
        categoryName="Transporte"
        legend="badge"
        topRightAccessory={<Text>Accesorio</Text>}>
        <Text>Contenido</Text>
      </CategoryFrame>,
    );

    expect(screen.getByTestId('category-frame-accessory')).toHaveProp(
      'className',
      expect.stringContaining('right-4 top-0'),
    );
    expect(screen.getByText('Accesorio')).toBeOnTheScreen();

    await render(
      <CategoryFrame categoryName="Transporte" legend="badge">
        <Text>Contenido</Text>
      </CategoryFrame>,
    );
    expect(screen.queryByTestId('category-frame-accessory')).toBeNull();
  });
});

