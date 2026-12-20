import type MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';

import { normalizeCategoryName } from '@/utils/map/category-colors';

export type CategoryIconName = ComponentProps<typeof MaterialIcons>['name'];

// Icono genérico para «Otras incidencias» y para categorías que aún no tienen
// icono propio (p. ej. si el backend añade una nueva).
export const DEFAULT_CATEGORY_ICON: CategoryIconName = 'category';

// Iconos por nombre normalizado: las categorías del backend y las del mock.
const CATEGORY_ICONS: Readonly<Record<string, CategoryIconName>> = {
  'alumbrado publico': 'lightbulb',
  'limpieza viaria': 'cleaning-services',
  'residuos y recogida': 'delete',
  'aceras y calzadas': 'construction',
  accesibilidad: 'accessible',
  'senalizacion y regulacion del trafico': 'traffic',
  'parques y zonas verdes': 'park',
  'mobiliario urbano': 'chair',
  'objetos urbanos': 'chair',
  'agua y saneamiento': 'water-drop',
  transporte: 'directions-bus',
};

// Devuelve el icono de MaterialIcons de una categoría a partir de su nombre.
export function getCategoryIcon(categoryName: string | null): CategoryIconName {
  if (categoryName === null) return DEFAULT_CATEGORY_ICON;
  return CATEGORY_ICONS[normalizeCategoryName(categoryName)] ?? DEFAULT_CATEGORY_ICON;
}
