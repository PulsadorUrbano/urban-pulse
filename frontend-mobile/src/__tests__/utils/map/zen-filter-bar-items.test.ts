import { getCategoryColor } from '@/utils/map/category-colors';
import {
  ALL_CATEGORIES_BAR_ITEM_ID,
  buildAgeBarItems,
  buildCategoryBarItems,
} from '@/utils/map/zen-filter-bar-items';

describe('buildCategoryBarItems', () => {
  const categories = [
    { id: 'category-lighting', name: 'Alumbrado público' },
    { id: 'category-transport', name: 'Transporte' },
  ];

  it('empieza por «Todas las categorías», elegida si no hay ninguna', () => {
    const items = buildCategoryBarItems(categories, []);

    expect(items.map((item) => item.id)).toEqual([
      ALL_CATEGORIES_BAR_ITEM_ID,
      'category-lighting',
      'category-transport',
    ]);
    expect(items[0]).toEqual(expect.objectContaining({ label: 'Todas las categorías', isSelected: true }));
  });

  it('cada categoría lleva su icono y su color, y se marca la elegida', () => {
    const items = buildCategoryBarItems(categories, ['category-transport']);

    expect(items[0].isSelected).toBe(false);
    expect(items[2]).toEqual(
      expect.objectContaining({
        label: 'Transporte',
        icon: 'directions-bus',
        accentColor: getCategoryColor('Transporte'),
        isSelected: true,
      }),
    );
    expect(items[1].isSelected).toBe(false);
  });
});

describe('buildAgeBarItems', () => {
  it('ofrece las cuatro antigüedades y marca la elegida', () => {
    const items = buildAgeBarItems('7d');

    expect(items.map((item) => item.shortLabel)).toEqual(['Todas', '7 d', '30 d', '90 d']);
    expect(items.filter((item) => item.isSelected).map((item) => item.id)).toEqual(['7d']);
  });
});
