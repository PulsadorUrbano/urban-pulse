/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { CategoryChip, NO_CATEGORY_LABEL } from '@/components/category-chip';
import { toTintColor } from '@/utils/color';
import { getCategoryTintColor, NEUTRAL_CATEGORY_COLOR } from '@/utils/map/category-colors';

describe('CategoryChip', () => {
  it('muestra el nombre sobre el color clarito de la categoría', async () => {
    await render(<CategoryChip categoryName="Alumbrado público" />);

    expect(screen.getByText('Alumbrado público')).toBeOnTheScreen();
    const chipStyle = StyleSheet.flatten(screen.getByTestId('category-chip').props.style);
    expect(chipStyle.backgroundColor).toBe(getCategoryTintColor('Alumbrado público'));
    expect(screen.getByTestId('category-chip')).toHaveProp(
      'className',
      expect.stringContaining('rounded-control'),
    );
  });

  it('sin categoría muestra «Sin categoría» con el gris neutro', async () => {
    await render(<CategoryChip categoryName={null} />);

    expect(screen.getByText(NO_CATEGORY_LABEL)).toBeOnTheScreen();
    const chipStyle = StyleSheet.flatten(screen.getByTestId('category-chip').props.style);
    expect(chipStyle.backgroundColor).toBe(toTintColor(NEUTRAL_CATEGORY_COLOR));
  });
});
