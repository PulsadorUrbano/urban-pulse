import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { Category } from '@/types/category';
import { getCategoryIcon } from '@/utils/category-icons';
import { getCategoryColor, getCategoryTintColor } from '@/utils/map/category-colors';

// Color de los iconos sobre el círculo de color de la categoría: siempre blanco,
// porque todos los colores de categoría del mapa son intensos.
const CATEGORY_ICON_FOREGROUND = '#FFFFFF';
const CHECK_BADGE_SIZE = 22;

export interface CategoryTileProps {
  category: Category;
  isSelected: boolean;
  onPress: (categoryId: string) => void;
}

// Casilla de la cuadrícula de categorías: rectángulo redondeado con el icono en
// el color de la categoría (el mismo que en el mapa). Al seleccionarse se rellena
// con ese color en clarito y aparece un check con un pequeño rebote.
export function CategoryTile({ category, isSelected, onPress }: CategoryTileProps) {
  const categoryColor = getCategoryColor(category.name);
  // Si ya nace seleccionada (al reabrir la hoja), el check se muestra sin animar.
  // Se crea una sola vez con `useState` (leer un ref durante el render no se permite).
  const [checkScale] = useState(() => new Animated.Value(isSelected ? 1 : 0));
  const wasSelectedRef = useRef(isSelected);

  useEffect(() => {
    const wasSelected = wasSelectedRef.current;
    wasSelectedRef.current = isSelected;
    if (!isSelected) {
      checkScale.setValue(0);
      return;
    }
    if (wasSelected) return;

    let isCancelled = false;
    // Con «reducir movimiento» activado, el check aparece directamente.
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((shouldReduceMotion) => {
        if (isCancelled) return;
        if (shouldReduceMotion) {
          checkScale.setValue(1);
          return;
        }
        Animated.spring(checkScale, {
          toValue: 1,
          friction: 4,
          tension: 160,
          useNativeDriver: true,
        }).start();
      });

    return () => {
      isCancelled = true;
    };
  }, [isSelected, checkScale]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Categoría ${category.name}`}
      accessibilityState={{ selected: isSelected }}
      onPress={() => onPress(category.id)}
      className="w-1/3 p-1 active:opacity-70">
      <View
        testID={`category-tile-${category.id}`}
        className={`min-h-[104px] items-center justify-center gap-2 rounded-control border px-2 py-3${
          isSelected ? '' : ' border-border bg-surface'
        }`}
        // El color de la categoría es dinámico: solo el relleno y el borde de la
        // selección van en `style`.
        style={
          isSelected
            ? { backgroundColor: getCategoryTintColor(category.name), borderColor: categoryColor }
            : undefined
        }>
        <View
          className="h-10 w-10 items-center justify-center rounded-full"
          style={{ backgroundColor: categoryColor }}>
          {/* Icono decorativo: el nombre ya identifica la categoría */}
          <MaterialIcons
            name={getCategoryIcon(category.name)}
            size={22}
            color={CATEGORY_ICON_FOREGROUND}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </View>
        <ThemedText type="small" numberOfLines={2} className="text-center">
          {category.name}
        </ThemedText>

        {isSelected ? (
          // Animated.View no está registrado en css-interop: se usa StyleSheet.
          <Animated.View
            testID="category-tile-check"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.checkBadge,
              { backgroundColor: categoryColor, transform: [{ scale: checkScale }] },
            ]}>
            <MaterialIcons name="check" size={15} color={CATEGORY_ICON_FOREGROUND} />
          </Animated.View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  checkBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: CHECK_BADGE_SIZE,
    height: CHECK_BADGE_SIZE,
    borderRadius: CHECK_BADGE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
