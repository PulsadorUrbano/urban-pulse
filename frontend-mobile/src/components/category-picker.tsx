import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Modal, Pressable, useWindowDimensions, View } from 'react-native';

import { CategoryTile } from '@/components/category-tile';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import type { Category } from '@/types/category';
import { getCategoryIcon } from '@/utils/category-icons';
import { getCategoryColor, getCategoryTintColor } from '@/utils/map/category-colors';

// Fracción de la altura de la ventana que puede ocupar la hoja inferior.
const SHEET_MAX_HEIGHT_RATIO = 0.8;
// Columnas de la cuadrícula de categorías.
const CATEGORY_GRID_COLUMNS = 3;
// Espera tras elegir una categoría antes de cerrar la hoja, para que se vea el
// relleno y la animación del check.
export const CATEGORY_SELECTION_CLOSE_DELAY_MS = 400;

export interface CategoryPickerProps {
  categories: Category[];
  selectedCategoryId: string | null;
  isLoading: boolean;
  errorMessage: string | null;
  onSelectCategory: (categoryId: string) => void;
  onClear: () => void;
}

// Control compacto de categoría: muestra la selección actual en la esquina del
// campo y delega la elección en una hoja inferior con una cuadrícula de casillas. Solo ofrece categorías del
// catálogo activo: el backend rechaza categorías de texto libre.
export function CategoryPicker({
  categories,
  selectedCategoryId,
  isLoading,
  errorMessage,
  onSelectCategory,
  onClear,
}: CategoryPickerProps) {
  const { height: windowHeight } = useWindowDimensions();

  const [isSheetVisible, setIsSheetVisible] = useState(false);

  // Timer que cierra la hoja tras elegir una categoría.
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cancela el cierre pendiente (al cerrar a mano, al reelegir o al desmontar).
  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => clearCloseTimer, []);

  // Se busca la categoría del catálogo por id. Si el id no existe todavía, se
  // usa una etiqueta genérica.
  const selectedCategory = selectedCategoryId
    ? categories.find((category) => category.id === selectedCategoryId) ?? null
    : null;

  const hasSelection = selectedCategoryId !== null;
  const displayName = selectedCategory?.name ?? (selectedCategoryId !== null ? 'Categoría' : '');
  // Color e icono salen del nombre real; con un id desconocido se usan los neutros.
  const selectedCategoryName = selectedCategory?.name ?? null;

  // Abre la hoja de categorías.
  const openSheet = () => {
    setIsSheetVisible(true);
  };

  // Cierra la hoja de categorías.
  const closeSheet = () => {
    clearCloseTimer();
    setIsSheetVisible(false);
  };

  // Selecciona una categoría del catálogo al momento y cierra la hoja tras una
  // breve pausa, para que se vea la casilla marcada.
  const handleSelectCategory = (categoryId: string) => {
    onSelectCategory(categoryId);
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setIsSheetVisible(false);
    }, CATEGORY_SELECTION_CLOSE_DELAY_MS);
  };

  return (
    <>
      {hasSelection ? (
        // Con categoría: rectángulo relleno con su color en clarito, con su icono
        <View
          className="max-w-full flex-row items-center gap-1.5 rounded-control py-1.5 pl-3 pr-1"
          style={{ backgroundColor: getCategoryTintColor(selectedCategoryName) }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Cambiar categoría, actual: ${displayName}`}
            onPress={openSheet}
            className="shrink flex-row items-center gap-1.5 active:opacity-70">
            {/* Icono decorativo: el nombre ya identifica la categoría */}
            <MaterialIcons
              name={getCategoryIcon(selectedCategoryName)}
              size={16}
              color={getCategoryColor(selectedCategoryName)}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <ThemedText type="small" numberOfLines={1} className="shrink">
              {displayName}
            </ThemedText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quitar categoría"
            hitSlop={Spacing.two}
            onPress={onClear}
            className="px-2 py-0.5 active:opacity-70">
            <ThemedText type="small" themeColor="textSecondary">
              ×
            </ThemedText>
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Añadir categoría"
          onPress={openSheet}
          className="max-w-full shrink rounded-control bg-element px-3 py-1.5 active:opacity-70">
          <ThemedText type="smallBold" themeColor="brand" numberOfLines={1} className="shrink">
            Añadir categoría +
          </ThemedText>
        </Pressable>
      )}

      <Modal transparent animationType="slide" visible={isSheetVisible} onRequestClose={closeSheet}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar selector de categorías"
          onPress={closeSheet}
          className="flex-1 justify-end bg-black/40">
          {/* El View captura el toque dentro del panel para que no cierre la hoja; a diferencia
              de un Pressable vacío, no compite con el gesto de scroll de la lista. */}
          <View onStartShouldSetResponder={() => true}>
            <ThemedView
              type="surface"
              className="gap-3 rounded-t-3xl px-5 pb-8 pt-6"
              style={{ maxHeight: windowHeight * SHEET_MAX_HEIGHT_RATIO }}>
              <ThemedText type="smallBold" className="px-1">
                Elige una categoría
              </ThemedText>

              {isLoading ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Cargando categorías…
                </ThemedText>
              ) : null}

              {errorMessage ? (
                <ThemedText type="small" themeColor="error">
                  {errorMessage}
                </ThemedText>
              ) : null}

              <FlatList
                data={categories}
                keyExtractor={(category) => category.id}
                numColumns={CATEGORY_GRID_COLUMNS}
                // Se compensa el margen de cada casilla para alinear la cuadrícula con el título
                className="-mx-1 shrink grow-0"
                renderItem={({ item: category }) => (
                  <CategoryTile
                    category={category}
                    isSelected={category.id === selectedCategoryId}
                    onPress={handleSelectCategory}
                  />
                )}
              />
            </ThemedView>
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
