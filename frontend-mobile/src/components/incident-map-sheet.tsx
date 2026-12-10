import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Animated, { LinearTransition, SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { CategoryFrame } from '@/components/category-frame';
import { IncidentPhotoViewer } from '@/components/incident-photo-viewer';
import { IncidentStatusText } from '@/components/incident-status-badge';
import { InlineNotice } from '@/components/inline-notice';
import { PrimaryButton } from '@/components/primary-button';
import { SheetCloseButton } from '@/components/sheet-close-button';
import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import type { MapIncident, MapIncidentDetailState } from '@/types/incident-map';
import { getCategoryColor } from '@/utils/map/category-colors';
import { formatRelativeIncidentDate } from '@/utils/relative-date';

export interface IncidentMapSheetProps {
  incident: MapIncident | null;
  // Estado de carga del detalle (fotos) de la incidencia seleccionada.
  detail: MapIncidentDetailState;
  onClose: () => void;
  // Separación inferior: la tarjeta flota por encima de la tab bar.
  bottomOffset?: number;
  // Retraso de la entrada (ms): al venir de la lista, espera a que esta termine de bajar.
  enterDelayMs?: number;
}

// Alto de la zona superior de la ficha (foto, carga o cabecera de categoría).
const MEDIA_HEIGHT = 170;
const SHEET_SIDE_MARGIN = 12;
const SHEET_RESIZE_DURATION_MS = 220;

// Ficha flotante sobre el mapa con el resumen de la incidencia seleccionada. El
// borde y el badge superior llevan el color de su categoría.
export function IncidentMapSheet({
  incident,
  detail,
  onClose,
  bottomOffset = 0,
  enterDelayMs = 0,
}: IncidentMapSheetProps) {
  const theme = useTheme();

  if (incident === null) return null;

  const hasImages = !detail.isLoading && !detail.errorMessage && detail.images.length > 0;
  const relativeDate = formatRelativeIncidentDate(incident.createdAt);

  // Zona superior: el título, estado y categoría no esperan al detalle; solo esta zona.
  const renderMedia = () => {
    if (detail.isLoading) {
      return (
        <View
          className="items-center justify-center rounded-control bg-element"
          style={{ height: MEDIA_HEIGHT }}>
          <ActivityIndicator accessibilityLabel="Cargando fotos" color={theme.brand} />
        </View>
      );
    }
    if (detail.errorMessage) {
      return (
        <InlineNotice message={detail.errorMessage}>
          <PrimaryButton label="Reintentar" variant="secondary" onPress={detail.retry} />
        </InlineNotice>
      );
    }
    if (hasImages) {
      return <IncidentPhotoViewer images={detail.images} height={MEDIA_HEIGHT} />;
    }
    // Sin fotos: recuadro neutro con «Sin imágenes» (la categoría ya va en el badge)
    return (
      <View
        testID="incident-map-sheet-no-images"
        className="flex-row items-center justify-center gap-2 rounded-control bg-element py-8">
        {/* Icono decorativo: el texto ya explica que no hay imágenes. Su color es una prop */}
        <MaterialIcons
          name="hide-image"
          size={22}
          color={theme.textSecondary}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <ThemedText type="small" themeColor="textSecondary">
          Sin imágenes
        </ThemedText>
      </View>
    );
  };

  return (
    <Animated.View
      entering={SlideInDown.duration(250).delay(enterDelayMs)}
      // Al cerrarse, se desliza hacia abajo (simétrico a la entrada)
      exiting={SlideOutDown.duration(200)}
      // Al cargar el detalle la zona superior cambia de alto (p. ej. de «Cargando
      // fotos» a «Sin imágenes»): la ficha se ajusta con suavidad en vez de dar un salto.
      layout={LinearTransition.duration(SHEET_RESIZE_DURATION_MS)}
      style={[styles.container, { bottom: bottomOffset }]}
      testID="incident-map-sheet">
      <CategoryFrame
        testID="incident-map-sheet-card"
        categoryName={incident.category}
        legend="badge"
        // Cerrar va sobre el borde, en la esquina superior derecha (frente al badge)
        topRightAccessory={
          <SheetCloseButton
            onPress={onClose}
            variant="badge"
            badgeColor={getCategoryColor(incident.category)}
          />
        }
        className="gap-3 p-3 pt-4 shadow-lg">
        {renderMedia()}

        <View className="gap-1.5 px-1">
          <ThemedText type="default" className="font-semibold">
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

        {detail.backendFallbackNotice ? (
          <InlineNotice message={detail.backendFallbackNotice} />
        ) : null}

        <PrimaryButton
          label="Ver detalle"
          onPress={() => router.push(`/incidents/${incident.id}`)}
        />
      </CategoryFrame>
    </Animated.View>
  );
}

// Animated.View de reanimated no está registrado en css-interop, por lo que se
// posiciona con StyleSheet en lugar de `className`.
const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: SHEET_SIDE_MARGIN,
    right: SHEET_SIDE_MARGIN,
  },
});
