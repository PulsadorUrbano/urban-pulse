import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import { useState } from 'react';
import {
  FlatList,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import type { CreatedIncidentImage } from '@/types/incident';

export interface IncidentPhotoViewerProps {
  images: CreatedIncidentImage[];
  // Alto del visor; por defecto `VIEWER_HEIGHT` (la ficha del mapa usa uno menor).
  height?: number;
}

// Alto fijo de cada página del visor. El ancho de cada página es el ancho real
// del contenedor, medido con `onLayout`, para que `pagingEnabled` encaje con el
// ancho visible también en web (contenedor limitado por `MaxContentWidth`).
// Hasta que llega la primera medición se usa el ancho de la ventana, de modo que
// la lista se pinta desde el primer render (sin parpadeo) y se corrige sola.
const VIEWER_HEIGHT = 240;

// Visor horizontal de fotos de una incidencia (detalle, solo lectura).
// Componente 100% presentacional: recibe las imágenes ya resueltas
// (`images[].url`) y no depende de sesión, red ni navegación.
export function IncidentPhotoViewer({ images, height = VIEWER_HEIGHT }: IncidentPhotoViewerProps) {
  const theme = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  // Página visible, para el contador «1 / N».
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  // Ancho medido del contenedor; 0 hasta el primer layout.
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const pageWidth = measuredWidth > 0 ? measuredWidth : windowWidth;

  const handleContainerLayout = (event: LayoutChangeEvent) => {
    setMeasuredWidth(event.nativeEvent.layout.width);
  };

  // Al terminar de deslizar se calcula la página visible a partir del desplazamiento.
  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const pageIndex = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    setCurrentPageIndex(Math.min(Math.max(pageIndex, 0), images.length - 1));
  };

  // Sin fotos adjuntas: placeholder discreto en vez de `null`, para dejar
  // explícito al usuario que la incidencia no tiene imágenes (mismo criterio
  // de estados vacíos explícitos ya usado en el resto de la feature, en vez
  // de omitir el bloque en silencio).
  if (images.length === 0) {
    return (
      <View
        testID="incident-photo-viewer-empty"
        className="items-center justify-center gap-2 rounded-card bg-element px-4 py-8">
        {/* Icono decorativo: el texto ya explica que no hay fotos. Su color es una prop */}
        <MaterialIcons
          name="hide-image"
          size={32}
          color={theme.textSecondary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <ThemedText type="small" themeColor="textSecondary">
          Sin fotos adjuntas
        </ThemedText>
      </View>
    );
  }

  return (
    <View
      testID="incident-photo-viewer"
      className="overflow-hidden rounded-card bg-element"
      style={{ height }}
      onLayout={handleContainerLayout}>
      <FlatList
        horizontal
        pagingEnabled
        data={images}
        keyExtractor={(image) => image.id}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        renderItem={({ item }) => (
          <Image
            source={{ uri: item.url }}
            accessibilityRole="image"
            accessibilityLabel="Foto de la incidencia"
            contentFit="cover"
            style={{ width: pageWidth, height }}
          />
        )}
      />
      {images.length > 1 ? (
        // Contador sobre la foto: fondo oscuro translúcido para leerse sobre cualquier imagen
        <View
          testID="incident-photo-viewer-counter"
          pointerEvents="none"
          className="absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-1">
          <Text
            accessibilityLabel={`Foto ${currentPageIndex + 1} de ${images.length}`}
            className="text-xs font-bold text-white">
            {`${currentPageIndex + 1} / ${images.length}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
