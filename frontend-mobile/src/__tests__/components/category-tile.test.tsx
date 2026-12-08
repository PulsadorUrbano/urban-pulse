/// <reference types="jest" />
import { render, screen, userEvent } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { CategoryTile } from '@/components/category-tile';
import type { Category } from '@/types/category';
import { getCategoryColor, getCategoryTintColor } from '@/utils/map/category-colors';

const category: Category = { id: '2', name: 'Alumbrado público' };

describe('CategoryTile', () => {
  it('sin seleccionar es un rectángulo con borde y fondo de superficie, sin check', async () => {
    await render(<CategoryTile category={category} isSelected={false} onPress={jest.fn()} />);

    const tile = screen.getByTestId('category-tile-2');
    expect(tile.props.className).toContain('rounded-control');
    expect(tile.props.className).toContain('border-border bg-surface');
    expect(screen.queryByTestId('category-tile-check', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByRole('button', { name: 'Categoría Alumbrado público' })).toHaveProp(
      'accessibilityState',
      { selected: false },
    );
  });

  it('seleccionada se rellena con el color clarito de su categoría y muestra el check', async () => {
    await render(<CategoryTile category={category} isSelected onPress={jest.fn()} />);

    const tileStyle = StyleSheet.flatten(screen.getByTestId('category-tile-2').props.style);
    expect(tileStyle.backgroundColor).toBe(getCategoryTintColor(category.name));
    expect(tileStyle.borderColor).toBe(getCategoryColor(category.name));
    expect(screen.getByTestId('category-tile-check', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('al pasar a seleccionada aparece el check', async () => {
    const { rerender } = await render(
      <CategoryTile category={category} isSelected={false} onPress={jest.fn()} />,
    );

    await rerender(<CategoryTile category={category} isSelected onPress={jest.fn()} />);

    expect(screen.getByTestId('category-tile-check', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('al pulsarla llama a onPress con el id de la categoría', async () => {
    const user = userEvent.setup();
    const onPress = jest.fn();
    await render(<CategoryTile category={category} isSelected={false} onPress={onPress} />);

    await user.press(screen.getByRole('button', { name: 'Categoría Alumbrado público' }));

    expect(onPress).toHaveBeenCalledWith('2');
  });
});
