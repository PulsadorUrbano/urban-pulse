import { Image } from 'expo-image';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IncidentStatusBadge } from '@/components/incident-status-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useTheme } from '@/hooks/use-theme';
import type { IncidentThumbnailUrlById } from '@/hooks/use-incident-group-thumbnails';
import type { MapIncident } from '@/types/incident-map';

export interface IncidentMapGroupSheetProps {
  // Incidencias superpuestas del cluster pulsado; `null` = hoja cerrada.
  incidents: MapIncident[] | null;
  thumbnailUrlById: IncidentThumbnailUrlById;
  isLoadingThumbnails: boolean;
  onSelectIncident: (incident: MapIncident) => void;
  onClose: () => void;
  // Separación inferior opcional (p. ej. la altura de la tab bar).
  bottomOffset?: number;
}

// La lista ocupa como mucho esta fracción de la pantalla; el resto hace scroll.
const LIST_MAX_HEIGHT_RATIO = 0.45;

interface GroupRowProps {
  incident: MapIncident;
  thumbnailUrl: string | null;
  isLoadingThumbnail: boolean;
  onPress: (incident: MapIncident) => void;
}

// Fila de la lista: título, estado y categoría, con la miniatura a la derecha si la hay.
function GroupRow({ incident, thumbnailUrl, isLoadingThumbnail, onPress }: GroupRowProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${incident.title}`}
      onPress={() => onPress(incident)}
      className="flex-row items-center gap-3 py-3 active:opacity-70">
      <View className="flex-1 gap-1">
        <ThemedText type="smallBold">{incident.title}</ThemedText>
        <IncidentStatusBadge status={incident.status} />
        <ThemedText type="small" themeColor="textSecondary">
          {incident.category ?? 'Sin categoría'}
        </ThemedText>
      </View>
      {thumbnailUrl ? (
        <Image
          source={{ uri: thumbnailUrl }}
          accessibilityRole="image"
          accessibilityLabel={`Foto de ${incident.title}`}
          contentFit="cover"
          style={styles.thumbnail}
        />
      ) : isLoadingThumbnail ? (
        <ActivityIndicator accessibilityLabel="Cargando foto" color={theme.text} />
      ) : null}
    </Pressable>
  );
}

// Bottom sheet con la lista de incidencias superpuestas en un mismo punto del
// mapa. Mismo aspecto que `IncidentMapSheet`; al pulsar una fila se abre esa
// incidencia en la hoja de detalle.
export function IncidentMapGroupSheet({
  incidents,
  thumbnailUrlById,
  isLoadingThumbnails,
  onSelectIncident,
  onClose,
  bottomOffset = 0,
}: IncidentMapGroupSheetProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  if (incidents === null) return null;

  return (
    <Animated.View
      entering={SlideInDown.duration(250)}
      style={[styles.container, { bottom: bottomOffset }]}
      testID="incident-map-group-sheet">
      <ThemedView
        type="backgroundElement"
        className="gap-1 rounded-t-3xl px-4 pt-4"
        style={{ paddingBottom: insets.bottom + 16 }}>
        <View className="flex-row items-center justify-between gap-3">
          <ThemedText type="smallBold">{incidents.length} incidencias en este punto</ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
            onPress={onClose}
            hitSlop={12}
            className="active:opacity-70">
            <ThemedText type="smallBold">✕</ThemedText>
          </Pressable>
        </View>

        <FlatList
          data={incidents}
          keyExtractor={(incident) => incident.id}
          style={{ maxHeight: windowHeight * LIST_MAX_HEIGHT_RATIO }}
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
    left: 0,
    right: 0,
  },
  thumbnail: {
    width: 48,
    height: 48,
    borderRadius: 8,
  },
});
