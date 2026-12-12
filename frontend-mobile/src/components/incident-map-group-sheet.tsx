import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { CategoryFrame } from '@/components/category-frame';
import { IncidentStatusText } from '@/components/incident-status-badge';
import { SheetCloseButton } from '@/components/sheet-close-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import type { IncidentThumbnailUrlById } from '@/hooks/use-incident-group-thumbnails';
import type { MapIncident } from '@/types/incident-map';
import { getCategoryIcon } from '@/utils/category-icons';
import { getCategoryColor, getCategoryTintColor } from '@/utils/map/category-colors';
import { formatRelativeIncidentDate } from '@/utils/relative-date';

export interface IncidentMapGroupSheetProps {
  // Incidencias superpuestas del cluster pulsado; `null` = hoja cerrada.
  incidents: MapIncident[] | null;
  thumbnailUrlById: IncidentThumbnailUrlById;
  isLoadingThumbnails: boolean;
  onSelectIncident: (incident: MapIncident) => void;
  onClose: () => void;
  // Separación inferior: la tarjeta flota por encima de la tab bar.
  bottomOffset?: number;
}

// La lista ocupa como mucho esta fracción de la pantalla; el resto hace scroll.
const LIST_MAX_HEIGHT_RATIO = 0.45;
const SHEET_SIDE_MARGIN = 12;
// Duración de la salida de la lista; la ficha que se abre desde ella espera este tiempo.
export const GROUP_SHEET_EXIT_DURATION_MS = 200;
const THUMBNAIL_SIZE = 56;

interface GroupRowProps {
  incident: MapIncident;
  thumbnailUrl: string | null;
  isLoadingThumbnail: boolean;
  onPress: (incident: MapIncident) => void;
}

// Fila de la lista: recuadro con el borde y el nombre de su categoría sobre el
// borde; a la izquierda, la miniatura o el icono de la categoría.
function GroupRow({ incident, thumbnailUrl, isLoadingThumbnail, onPress }: GroupRowProps) {
  const theme = useTheme();
  const relativeDate = formatRelativeIncidentDate(incident.createdAt);

  // Miniatura, carga o, sin foto, el icono de la categoría sobre su color clarito.
  const renderThumbnail = () => {
    if (thumbnailUrl) {
      return (
        <Image
          source={{ uri: thumbnailUrl }}
          accessibilityRole="image"
          accessibilityLabel={`Foto de ${incident.title}`}
          contentFit="cover"
          style={styles.thumbnail}
        />
      );
    }
    return (
      <View
        testID="incident-map-group-row-icon"
        className="items-center justify-center rounded-control"
        style={[styles.thumbnailBox, { backgroundColor: getCategoryTintColor(incident.category) }]}>
        {isLoadingThumbnail ? (
          <ActivityIndicator accessibilityLabel="Cargando foto" color={theme.brand} />
        ) : (
          // Icono decorativo: el nombre de la categoría ya está sobre el borde
          <MaterialIcons
            name={getCategoryIcon(incident.category)}
            size={26}
            color={getCategoryColor(incident.category)}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        )}
      </View>
    );
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${incident.title}`}
      onPress={() => onPress(incident)}
      className="active:opacity-70">
      <CategoryFrame
        testID="incident-map-group-row"
        categoryName={incident.category}
        legend="text"
        className="flex-row items-center gap-3 p-3 pt-4">
        {renderThumbnail()}
        <View className="flex-1 gap-1.5">
          <ThemedText type="smallBold" numberOfLines={2}>
            {incident.title}
          </ThemedText>
          <View className="flex-row flex-wrap items-center gap-1.5">
            <IncidentStatusText status={incident.status} />
            {relativeDate ? (
              <ThemedText type="small" themeColor="textSecondary">
                {`· ${relativeDate}`}
              </ThemedText>
            ) : null}
          </View>
        </View>
        {/* Chevron decorativo: indica que la fila abre la incidencia */}
        <MaterialIcons
          name="chevron-right"
          size={22}
          color={theme.textSecondary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      </CategoryFrame>
    </Pressable>
  );
}

// Tarjeta flotante con la lista de incidencias superpuestas en un mismo punto del
// mapa; al pulsar una fila se abre esa incidencia en su ficha.
export function IncidentMapGroupSheet({
  incidents,
  thumbnailUrlById,
  isLoadingThumbnails,
  onSelectIncident,
  onClose,
  bottomOffset = 0,
}: IncidentMapGroupSheetProps) {
  const { height: windowHeight } = useWindowDimensions();

  if (incidents === null) return null;

  return (
    <Animated.View
      entering={SlideInDown.duration(250)}
      // Al cerrarse, se desliza hacia abajo (simétrico a la entrada)
      exiting={SlideOutDown.duration(GROUP_SHEET_EXIT_DURATION_MS)}
      style={[styles.container, { bottom: bottomOffset }]}
      testID="incident-map-group-sheet">
      <ThemedView type="surface" className="gap-2 rounded-card p-4 shadow-lg">
        <View className="flex-row items-center justify-between gap-3">
          <ThemedText type="smallBold">{incidents.length} incidencias en este punto</ThemedText>
          <SheetCloseButton onPress={onClose} />
        </View>

        <FlatList
          data={incidents}
          keyExtractor={(incident) => incident.id}
          style={{ maxHeight: windowHeight * LIST_MAX_HEIGHT_RATIO }}
          contentContainerClassName="gap-2"
          renderItem={({ item }) => (
            <GroupRow
              incident={item}
              thumbnailUrl={thumbnailUrlById[item.id] ?? null}
              isLoadingThumbnail={isLoadingThumbnails}
              onPress={onSelectIncident}
            />
          )}
        />
      </ThemedView>
    </Animated.View>
  );
}

// Animated.View de reanimated no está registrado en css-interop, y expo-image
// tampoco, por lo que se posicionan y dimensionan con StyleSheet.
const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: SHEET_SIDE_MARGIN,
    right: SHEET_SIDE_MARGIN,
  },
  thumbnail: {
    width: THUMBNAIL_SIZE,
    height: THUMBNAIL_SIZE,
    // Mismo radio que `rounded-control` (expo-image no admite clases)
    borderRadius: 14,
  },
  thumbnailBox: {
    width: THUMBNAIL_SIZE,
    height: THUMBNAIL_SIZE,
  },
});
