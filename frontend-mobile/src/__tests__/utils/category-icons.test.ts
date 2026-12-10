/// <reference types="jest" />
import { DEFAULT_CATEGORY_ICON, getCategoryIcon } from '@/utils/category-icons';

describe('getCategoryIcon', () => {
  it.each([
    ['Alumbrado público', 'lightbulb'],
    ['Limpieza viaria', 'cleaning-services'],
    ['Residuos y recogida', 'delete'],
    ['Aceras y calzadas', 'construction'],
    ['Accesibilidad', 'accessible'],
    ['Señalización y regulación del tráfico', 'traffic'],
    ['Parques y zonas verdes', 'park'],
    ['Mobiliario urbano', 'chair'],
    ['Agua y saneamiento', 'water-drop'],
    ['Transporte', 'directions-bus'],
    ['Objetos urbanos', 'chair'],
  ])('asigna a «%s» el icono %s', (categoryName, expectedIcon) => {
    expect(getCategoryIcon(categoryName)).toBe(expectedIcon);
  });

  it('ignora mayúsculas, tildes y espacios en los extremos', () => {
    expect(getCategoryIcon('  ALUMBRADO PUBLICO ')).toBe('lightbulb');
  });

  it('usa el icono genérico para «Otras incidencias», categorías desconocidas y null', () => {
    expect(getCategoryIcon('Otras incidencias')).toBe(DEFAULT_CATEGORY_ICON);
    expect(getCategoryIcon('Categoría nueva del backend')).toBe(DEFAULT_CATEGORY_ICON);
    expect(getCategoryIcon(null)).toBe(DEFAULT_CATEGORY_ICON);
  });
});
