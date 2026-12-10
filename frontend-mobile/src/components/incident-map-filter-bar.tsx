import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { FlatList, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ZenModeToggle } from '@/components/zen-mode-toggle';
import { useTheme } from '@/hooks/use-theme';
import type { Category } from '@/types/category';
import type { IncidentAgeFilter } from '@/types/incident-map';
import { getCategoryIcon } from '@/utils/category-icons';
import { getCategoryColor, getCategoryTintColor } from '@/utils/map/category-colors';

export interface IncidentMapFilterBarProps {
  age: IncidentAgeFilter;
  onAgeChange: (age: IncidentAgeFilter) => void;
  categories: Category[];
  selectedCategoryIds: string[];
  onToggleCategory: (categoryId: string) => void;
  onClearCategories: () => void;
  // Si se pasa, aparece el botón para activar el modo zen junto a la antigüedad.
  onEnableZenMode?: () => void;
}

const AGE_OPTIONS: readonly { value: IncidentAgeFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: '7d', label: '7 días' },
  { value: '30d', label: '30 días' },
  { value: '90d', label: '90 días' },
];

interface AgeSegmentProps {
  label: string;
  selected: boolean;
  onPress: () => void;
}

// Segmento del control de antigüedad: el elegido se rellena con el color de marca.
function AgeSegment({ label, selected, onPress }: AgeSegmentProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`rounded-full px-3 py-1.5 active:opacity-70${selected ? ' bg-brand' : ''}`}>
      <ThemedText
        type={selected ? 'smallBold' : 'small'}
        themeColor={selected ? 'brandForeground' : 'textSecondary'}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

interface CategoryFilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  // Nombre de la categoría para su icono y color; null = chip «Todas».
  categoryName: string | null;
}

// Chip flotante de categoría. Lleva siempre fondo opaco (`bg-surface`) para
// leerse sobre el mapa; al seleccionarse se tiñe con el color clarito de su
// categoría y el borde en el color completo (como la cuadrícula del formulario).
// El chip «Todas» seleccionado usa el color de marca.
function CategoryFilterChip({ label, selected, onPress, categoryName }: CategoryFilterChipProps) {
  const theme = useTheme();
  const isAllChip = categoryName === null;
  const categoryColor = isAllChip ? theme.brand : getCategoryColor(categoryName);
  const selectedFillClass = selected && isAllChip ? ' bg-brand' : '';
  const iconColor = selected && isAllChip ? theme.brandForeground : categoryColor;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className="rounded-full bg-surface shadow-sm active:opacity-70">
      <View
        testID={`map-filter-chip-${categoryName ?? 'all'}`}
        className={`flex-row items-center gap-1.5 rounded-full border px-3 py-2${
          selected ? '' : ' border-transparent'
        }${selectedFillClass}`}
        // Relleno y borde dependen del color de la categoría: van en `style`.
        style={
          selected && !isAllChip
            ? { backgroundColor: getCategoryTintColor(categoryName), borderColor: categoryColor }
            : selected
              ? { borderColor: categoryColor }
              : undefined
        }>
        {/* Icono decorativo: el texto ya identifica el filtro. Su color es una prop */}
        <MaterialIcons
          name={isAllChip ? 'apps' : getCategoryIcon(categoryName)}
          size={16}
          color={iconColor}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <ThemedText
          type={selected ? 'smallBold' : 'small'}
          themeColor={selected && isAllChip ? 'brandForeground' : 'text'}>
          {label}
        </ThemedText>
      </View>
    </Pressable>
  );
}

// Barra de chips flotantes sobre el mapa: antigüedad y categorías.
export function IncidentMapFilterBar({
  age,
  onAgeChange,
  categories,
  selectedCategoryIds,
  onToggleCategory,
  onClearCategories,
  onEnableZenMode,
}: IncidentMapFilterBarProps) {
  const categoryChips: (Category | null)[] = [null, ...categories];

  return (
    <View className="gap-2" testID="incident-map-filter-bar">
      <View className="mx-4 flex-row items-center gap-2">
        {/* Control segmentado de antigüedad: una sola píldora flotante */}
        <View
          testID="map-age-filter"
          className="flex-row self-start rounded-full bg-surface p-1 shadow-md">
          {AGE_OPTIONS.map((option) => (
            <AgeSegment
              key={option.value}
              label={option.label}
              selected={age === option.value}
              onPress={() => onAgeChange(option.value)}
            />
          ))}
        </View>
        {onEnableZenMode ? (
          <ZenModeToggle isZenModeEnabled={false} onToggle={onEnableZenMode} />
        ) : null}
      </View>
      <FlatList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={categoryChips}
        keyExtractor={(item) => item?.id ?? 'all-categories'}
        // Margen vertical para que no se recorte la sombra de los chips
        contentContainerClassName="gap-2 px-4 py-1"
        renderItem={({ item }) =>
          item === null ? (
            <CategoryFilterChip
              label="Todas"
              selected={selectedCategoryIds.length === 0}
              onPress={onClearCategories}
              categoryName={null}
            />
          ) : (
            <CategoryFilterChip
              label={item.name}
              selected={selectedCategoryIds.includes(item.id)}
              onPress={() => onToggleCategory(item.id)}
              categoryName={item.name}
            />
          )
        }
      />
    </View>
  );
}
