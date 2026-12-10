import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { NO_CATEGORY_LABEL } from '@/components/category-chip';
import { getCategoryIcon } from '@/utils/category-icons';
import { getCategoryColor } from '@/utils/map/category-colors';

// `text`: el nombre corta el borde, como la leyenda de un campo de formulario.
// `badge`: el nombre va en una píldora del color de la categoría sobre el borde.
export type CategoryFrameLegend = 'text' | 'badge';

export interface CategoryFrameProps {
  // Nombre de la categoría; null = sin categoría (gris neutro).
  categoryName: string | null;
  legend: CategoryFrameLegend;
  children: ReactNode;
  // Clases extra del recuadro (relleno, sombra…).
  className?: string;
  testID?: string;
  // Elemento opcional montado sobre el borde, en la esquina superior derecha
  // (p. ej. el botón de cerrar), simétrico a la leyenda.
  topRightAccessory?: ReactNode;
}

// Color del texto y del icono dentro de la píldora: los colores de categoría son intensos.
const BADGE_FOREGROUND = '#FFFFFF';

// Recuadro con el borde del color de su categoría y el nombre de la categoría
// montado sobre el borde superior. Así la categoría se ve sin añadir otro campo.
export function CategoryFrame({
  categoryName,
  legend,
  children,
  className,
  testID,
  topRightAccessory,
}: CategoryFrameProps) {
  const categoryColor = getCategoryColor(categoryName);
  const categoryLabel = categoryName ?? NO_CATEGORY_LABEL;
  const isBadge = legend === 'badge';
  const extraClass = className ? ` ${className}` : '';

  return (
    // El margen superior deja sitio a la mitad de la leyenda que sobresale del borde.
    <View className={isBadge ? 'pt-3' : 'pt-2'}>
      <View
        testID={testID}
        className={`rounded-card bg-surface ${isBadge ? 'border-2' : 'border'}${extraClass}`}
        // El color del borde depende de la categoría: va en `style`.
        style={{ borderColor: categoryColor }}>
        {children}
      </View>

      {isBadge ? (
        <View
          testID="category-frame-badge"
          accessibilityLabel={`Categoría ${categoryLabel}`}
          className="absolute left-4 top-0 max-w-[80%] flex-row items-center gap-1 rounded-full px-2.5 py-1"
          style={{ backgroundColor: categoryColor }}>
          {/* Icono decorativo: el nombre ya identifica la categoría */}
          <MaterialIcons
            name={getCategoryIcon(categoryName)}
            size={14}
            color={BADGE_FOREGROUND}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <Text numberOfLines={1} className="shrink text-xs font-bold leading-4 text-white">
            {categoryLabel}
          </Text>
        </View>
      ) : (
        // Fondo `bg-surface` para «cortar» el borde detrás del texto
        <View
          testID="category-frame-legend"
          className="absolute left-3 top-0 max-w-[80%] bg-surface px-1.5">
          <Text
            numberOfLines={1}
            accessibilityLabel={`Categoría ${categoryLabel}`}
            className="text-xs font-bold leading-4"
            style={{ color: categoryColor }}>
            {categoryLabel}
          </Text>
        </View>
      )}

      {/* Dentro del envoltorio (no del recuadro) para que toda su área sea pulsable en iOS */}
      {topRightAccessory ? (
        <View testID="category-frame-accessory" className="absolute right-4 top-0">
          {topRightAccessory}
        </View>
      ) : null}
    </View>
  );
}
