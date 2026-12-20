import type { Category } from '@/types/category';
import type { IncidentAgeFilter } from '@/types/incident-map';
import { type CategoryIconName, getCategoryIcon } from '@/utils/category-icons';
import { getCategoryColor, getCategoryTintColor } from '@/utils/map/category-colors';

// Elemento de la barra lateral del modo zen.
export interface ZenFilterBarItem<TId extends string = string> {
  id: TId;
  // Nombre completo: se ve junto al elemento señalado y lo lee VoiceOver.
  label: string;
  // Texto dentro del círculo (antigüedad) o icono (categorías).
  shortLabel: string | null;
  icon: CategoryIconName | null;
  // Color de la categoría (relleno clarito y borde al elegirla); null = color de marca.
  accentColor: string | null;
  tintColor: string | null;
  isSelected: boolean;
}

// Id del elemento «Todas» de la barra de categorías (quita el filtro).
export const ALL_CATEGORIES_BAR_ITEM_ID = '__all__';

// Barra de categorías: «Todas» y una por categoría, con su icono y su color.
export function buildCategoryBarItems(
  categories: Category[],
  selectedCategoryIds: string[],
): ZenFilterBarItem[] {
  return [
    {
      id: ALL_CATEGORIES_BAR_ITEM_ID,
      label: 'Todas las categorías',
      shortLabel: null,
      icon: 'apps',
      accentColor: null,
      tintColor: null,
      isSelected: selectedCategoryIds.length === 0,
    },
    ...categories.map((category) => ({
      id: category.id,
      label: category.name,
      shortLabel: null,
      icon: getCategoryIcon(category.name),
      accentColor: getCategoryColor(category.name),
      tintColor: getCategoryTintColor(category.name),
      isSelected: selectedCategoryIds.includes(category.id),
    })),
  ];
}

const AGE_BAR_OPTIONS: readonly { value: IncidentAgeFilter; label: string; shortLabel: string }[] = [
  { value: 'all', label: 'Todas las fechas', shortLabel: 'Todas' },
  { value: '7d', label: 'Últimos 7 días', shortLabel: '7 d' },
  { value: '30d', label: 'Últimos 30 días', shortLabel: '30 d' },
  { value: '90d', label: 'Últimos 90 días', shortLabel: '90 d' },
];

// Barra de antigüedad: las mismas 4 opciones que en modo normal.
export function buildAgeBarItems(age: IncidentAgeFilter): ZenFilterBarItem<IncidentAgeFilter>[] {
  return AGE_BAR_OPTIONS.map((option) => ({
    id: option.value,
    label: option.label,
    shortLabel: option.shortLabel,
    icon: null,
    accentColor: null,
    tintColor: null,
    isSelected: age === option.value,
  }));
}
