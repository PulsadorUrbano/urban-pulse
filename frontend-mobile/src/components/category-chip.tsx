import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { getCategoryIcon } from '@/utils/category-icons';
import { getCategoryColor, getCategoryTintColor } from '@/utils/map/category-colors';

export interface CategoryChipProps {
  // Nombre de la categoría; null si la incidencia no tiene categoría.
  categoryName: string | null;
  className?: string;
}

// Texto que se muestra cuando la incidencia no tiene categoría.
export const NO_CATEGORY_LABEL = 'Sin categoría';

// Chip de solo lectura con el icono y el nombre de la categoría sobre su color
// clarito (el mismo color que en el mapa). Sin categoría usa el gris neutro.
export function CategoryChip({ categoryName, className }: CategoryChipProps) {
  const extraClass = className ? ` ${className}` : '';

  return (
    <View
      testID="category-chip"
      className={`flex-row items-center gap-1.5 self-start rounded-control px-3 py-1.5${extraClass}`}
      // El color depende de la categoría: solo el fondo va en `style`.
      style={{ backgroundColor: getCategoryTintColor(categoryName) }}>
      {/* Icono decorativo: el nombre ya identifica la categoría */}
      <MaterialIcons
        name={getCategoryIcon(categoryName)}
        size={16}
        color={getCategoryColor(categoryName)}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <ThemedText type="small" numberOfLines={1} className="shrink">
        {categoryName ?? NO_CATEGORY_LABEL}
      </ThemedText>
    </View>
  );
}
