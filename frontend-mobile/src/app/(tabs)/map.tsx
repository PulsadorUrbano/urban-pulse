import { Redirect, useFocusEffect } from 'expo-router';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { IncidentMap } from '@/components/incident-map';
import { IncidentMapFilterBar } from '@/components/incident-map-filter-bar';
import {
  GROUP_SHEET_EXIT_DURATION_MS,
  IncidentMapGroupSheet,
} from '@/components/incident-map-group-sheet';
import { IncidentMapSheet } from '@/components/incident-map-sheet';
import { InlineNotice } from '@/components/inline-notice';
import { LOCATE_ME_BUTTON_SIZE, LocateMeButton } from '@/components/locate-me-button';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { ZenFilterBar } from '@/components/zen-filter-bar';
import { ZEN_FILTER_TRIGGER_SIZE, ZenFilterTrigger } from '@/components/zen-filter-trigger';
import { ZenFilterWheel } from '@/components/zen-filter-wheel';
import { BottomTabInset } from '@/constants/theme';
import { useCategories } from '@/hooks/use-categories';
import { useIncidentGroupThumbnails } from '@/hooks/use-incident-group-thumbnails';
import { useIncidentMapDetail } from '@/hooks/use-incident-map-detail';
import { useIncidentMapFilters } from '@/hooks/use-incident-map-filters';
import { useMapIncidents } from '@/hooks/use-map-incidents';
import { useMapZenMode } from '@/hooks/use-map-zen-mode';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import type { MapIncident } from '@/types/incident-map';
import type { LocationCoordinates } from '@/types/location';
import {
  CLOSED_ZEN_WHEEL_STATE,
  type ZenFilterBarKind,
  type ZenWheelOption,
  type ZenWheelState,
} from '@/types/zen-mode';
import { isNativeMapSupported } from '@/utils/map/native-map-support';
import {
  ALL_CATEGORIES_BAR_ITEM_ID,
  buildAgeBarItems,
  buildCategoryBarItems,
} from '@/utils/map/zen-filter-bar-items';

// Separación entre los controles flotantes y la tab bar.
const FLOATING_MARGIN = 16;
// Margen derecho (`right-4`) y separación vertical (`gap-3`) de la columna de
// controles flotantes. Si cambian las clases, hay que cambiar también estos valores.
const FLOATING_CONTROLS_RIGHT = 16;
const FLOATING_CONTROLS_GAP = 12;
// La barra lateral del modo zen (`right-3`, 56 dp) comparte eje vertical con el
// circulito y el botón de mi ubicación (`right-4`, 48 dp) y se queda encima de ellos.
const ZEN_BAR_TOP_MARGIN = 16;

export default function MapScreen() {
  // Los hooks se llaman siempre antes de cualquier return condicional.
  const { user, token, isRestoringSession } = useSession();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { incidents, isLoading, errorMessage, backendFallbackNotice, reload } = useMapIncidents(
    user?.civicId ?? null,
    token,
  );
  const { categories } = useCategories();
  const {
    age,
    categoryIds,
    setAge,
    toggleCategory,
    clearCategories,
    selectSingleCategory,
    clearFilters,
    filteredIncidents,
  } = useIncidentMapFilters(incidents);
  const { isZenModeEnabled, setZenModeEnabled } = useMapZenMode();
  // Barra lateral del modo zen abierta desde la rueda (categorías o antigüedad).
  const [zenFilterBarKind, setZenFilterBarKind] = useState<ZenFilterBarKind>(null);
  // Rueda de filtros abierta mientras se mantiene pulsado el circulito.
  const [zenWheelState, setZenWheelState] = useState<ZenWheelState>(CLOSED_ZEN_WHEEL_STATE);

  // En modo zen solo cabe una categoría: si al entrar había varias, se conserva
  // la primera. Ajuste de estado durante el render, permitido por React.
  if (isZenModeEnabled && categoryIds.length > 1) {
    selectSingleCategory(categoryIds[0]);
  }

  // Las tabs no desmontan esta pantalla: tras crear una incidencia y volver, el
  // mapa quedaba obsoleto porque `useMapIncidents` solo carga al montar. El
  // primer foco se ignora (la carga inicial ya la hace el `useEffect` del hook)
  // y los reenfoques posteriores fuerzan un `reload()`.
  const hasFocusedOnceRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      reload();
    }, [reload]),
  );

  const [selectedIncident, setSelectedIncident] = useState<MapIncident | null>(null);
  // Incidencias superpuestas del cluster pulsado que el zoom no puede separar.
  const [selectedIncidentGroup, setSelectedIncidentGroup] = useState<MapIncident[] | null>(null);
  // La ficha abierta desde la lista del grupo entra cuando la lista ya ha bajado.
  const [isIncidentFromGroup, setIsIncidentFromGroup] = useState(false);
  const [focusCoordinates, setFocusCoordinates] = useState<LocationCoordinates | null>(null);

  const detail = useIncidentMapDetail(selectedIncident?.id ?? null, user?.civicId ?? null, token);
  const groupThumbnails = useIncidentGroupThumbnails(
    selectedIncidentGroup?.map((incident) => incident.id) ?? null,
    user?.civicId ?? null,
    token,
  );

  // Si los filtros (o una recarga) dejan fuera la incidencia seleccionada, se
  // cierra el sheet. Ajuste de estado durante el render, permitido por React.
  if (
    selectedIncident !== null &&
    !filteredIncidents.some((incident) => incident.id === selectedIncident.id)
  ) {
    setSelectedIncident(null);
  }

  // Misma regla para la lista de un grupo: si los filtros dejan fuera alguna de
  // sus incidencias, la lista se cierra (el cluster del mapa ya habrá cambiado).
  if (
    selectedIncidentGroup !== null &&
    !selectedIncidentGroup.every((groupIncident) =>
      filteredIncidents.some((incident) => incident.id === groupIncident.id),
    )
  ) {
    setSelectedIncidentGroup(null);
  }

  // Al pulsar una incidencia suelta se cierra la lista del grupo, y viceversa.
  const handleSelectIncident = (incident: MapIncident) => {
    setIsIncidentFromGroup(false);
    setSelectedIncidentGroup(null);
    setSelectedIncident(incident);
  };

  // Desde la lista: la ficha retrasa su entrada para no cruzarse con la salida de la lista.
  const handleSelectIncidentFromGroup = (incident: MapIncident) => {
    handleSelectIncident(incident);
    setIsIncidentFromGroup(true);
  };

  const handleSelectIncidentGroup = (incidentGroup: MapIncident[]) => {
    setSelectedIncident(null);
    setSelectedIncidentGroup(incidentGroup);
  };

  // Opción elegida en la rueda del modo zen (o con VoiceOver).
  const handleZenWheelOption = (option: ZenWheelOption) => {
    if (option === 'category' || option === 'age') {
      setZenFilterBarKind(option);
      return;
    }
    // Limpiar y salir quitan también la barra lateral.
    setZenFilterBarKind(null);
    if (option === 'clear') {
      clearFilters();
      return;
    }
    setZenModeEnabled(false);
  };

  // Elemento elegido en la barra de categorías: en modo zen, una sola o ninguna.
  const handleSelectZenCategory = (itemId: string) => {
    selectSingleCategory(itemId === ALL_CATEGORIES_BAR_ITEM_ID ? null : itemId);
  };

  // Cierra la ficha o la lista abierta (al tocar fuera de ellas).
  const closeSheets = () => {
    setSelectedIncident(null);
    setSelectedIncidentGroup(null);
  };

  // Mismo guard de sesión que HomeScreen y MyIncidentsScreen.
  if (!isRestoringSession && !user) {
    return <Redirect href="/login" />;
  }

  // Sin la clave de Google Maps, montar el mapa cerraría la app.
  if (!isNativeMapSupported()) {
    return (
      <ThemedView className="flex-1 items-center justify-center gap-2 p-6" testID="map-unavailable">
        <ThemedText className="text-center">
          El mapa todavía no está disponible en esta versión de la app
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" className="text-center">
          Puedes consultar tus incidencias en la pestaña «Mis incidencias»
        </ThemedText>
      </ThemedView>
    );
  }

  const isMapEmpty = !isLoading && !errorMessage && filteredIncidents.length === 0;
  // Las fichas flotan justo encima de la tab bar, que en iOS es translúcida y se
  // suma a la zona segura inferior; así no queda mapa «colándose» por debajo.
  const sheetBottomOffset = BottomTabInset + insets.bottom + FLOATING_MARGIN;
  const isAnySheetOpen = selectedIncident !== null || selectedIncidentGroup !== null;
  // Borde inferior de la barra lateral: justo encima del circulito.
  const zenBarBottom =
    BottomTabInset +
    FLOATING_MARGIN +
    LOCATE_ME_BUTTON_SIZE +
    FLOATING_CONTROLS_GAP +
    ZEN_FILTER_TRIGGER_SIZE +
    FLOATING_CONTROLS_GAP;

  return (
    <View className="flex-1">
      <IncidentMap
        incidents={filteredIncidents}
        onSelectIncident={handleSelectIncident}
        onSelectIncidentGroup={handleSelectIncidentGroup}
        focusCoordinates={focusCoordinates}
      />

      {/* Barra lateral fija del modo zen. Va antes que los avisos de arriba para que
          el error con «Reintentar» quede por encima; con una hoja abierta se oculta. */}
      {isZenModeEnabled && zenFilterBarKind !== null && !isAnySheetOpen ? (
        <View
          testID="map-zen-filter-bar"
          pointerEvents="box-none"
          className="absolute right-3"
          // Alto calculado a partir de la zona segura y de la columna de controles.
          style={{ top: insets.top + ZEN_BAR_TOP_MARGIN, bottom: zenBarBottom }}>
          {zenFilterBarKind === 'category' ? (
            <ZenFilterBar
              items={buildCategoryBarItems(categories, categoryIds)}
              onSelectItem={handleSelectZenCategory}
              accessibilityLabel="Filtrar por categoría"
            />
          ) : (
            <ZenFilterBar
              items={buildAgeBarItems(age)}
              onSelectItem={setAge}
              accessibilityLabel="Filtrar por antigüedad"
            />
          )}
        </View>
      ) : null}

      {/* Capa superior: `box-none` deja pasar los toques al mapa fuera de los controles. */}
      <SafeAreaView edges={['top']} pointerEvents="box-none" className="absolute inset-x-0 top-0">
        <View pointerEvents="box-none" className="gap-2 pt-2">
          {/* En modo zen no hay controles a la vista: se filtra con el circulito */}
          {isZenModeEnabled ? null : (
            <IncidentMapFilterBar
              age={age}
              onAgeChange={setAge}
              categories={categories}
              selectedCategoryIds={categoryIds}
              onToggleCategory={toggleCategory}
              onClearCategories={clearCategories}
              onEnableZenMode={() => setZenModeEnabled(true)}
            />
          )}

          {backendFallbackNotice && !isZenModeEnabled ? (
            // Base opaca con sombra: el fondo rojizo translúcido del aviso no se leería sobre el mapa
            <View className="mx-4 rounded-control bg-surface shadow-md">
              <InlineNotice message={backendFallbackNotice} />
            </View>
          ) : null}

          {errorMessage ? (
            <View className="mx-4 rounded-control bg-surface shadow-md">
              <InlineNotice message={errorMessage}>
                <PrimaryButton label="Reintentar" variant="secondary" onPress={reload} />
              </InlineNotice>
            </View>
          ) : null}

          {isLoading ? (
            <View pointerEvents="none" className="items-center" testID="map-loading">
              <View className="rounded-full bg-surface p-2 shadow-md">
                {/* `ActivityIndicator` no admite `className` para el color: se lee del tema */}
                <ActivityIndicator color={theme.brand} />
              </View>
            </View>
          ) : null}
        </View>
      </SafeAreaView>

      {isMapEmpty ? (
        <View
          pointerEvents="none"
          className="absolute inset-x-0 top-1/2 items-center px-6"
          testID="map-empty-state">
          <Card className="flex-row items-center gap-2 px-4 py-3">
            {/* Icono decorativo: el texto ya explica el estado vacío */}
            <MaterialIcons
              name="map"
              size={20}
              color={theme.textSecondary}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <ThemedText type="small" themeColor="textSecondary" className="text-center">
              No tienes incidencias activas en el mapa
            </ThemedText>
          </Card>
        </View>
      ) : null}

      {/* Rueda del modo zen, en abanico alrededor del circulito. Se pinta antes que
          la columna de controles para que el circulito quede por encima del velo. */}
      {isZenModeEnabled && zenWheelState.isOpen ? (
        <ZenFilterWheel
          highlightedOption={zenWheelState.highlightedOption}
          // Centro del circulito: la rueda sale alrededor de él.
          anchorRight={FLOATING_CONTROLS_RIGHT + ZEN_FILTER_TRIGGER_SIZE / 2}
          anchorBottom={
            BottomTabInset +
            FLOATING_MARGIN +
            LOCATE_ME_BUTTON_SIZE +
            FLOATING_CONTROLS_GAP +
            ZEN_FILTER_TRIGGER_SIZE / 2
          }
        />
      ) : null}

      {/* Columna de controles a la derecha, sobre la tab bar: en modo zen, el
          circulito va justo encima del botón de mi ubicación. Con una hoja abierta
          quedarían tapados, así que se ocultan. */}
      {!isAnySheetOpen ? (
        <View
          testID="map-floating-controls"
          pointerEvents="box-none"
          className="absolute right-4 items-center gap-3"
          style={{ bottom: BottomTabInset + FLOATING_MARGIN }}>
          {isZenModeEnabled ? (
            <ZenFilterTrigger
              onSelectOption={handleZenWheelOption}
              onWheelStateChange={setZenWheelState}
            />
          ) : null}
          <LocateMeButton onLocate={setFocusCoordinates} />
        </View>
      ) : null}

      {/* Con una ficha abierta, tocar fuera de ella la cierra. Capa transparente
          por encima del mapa y de los filtros, y por debajo de las fichas. */}
      {isAnySheetOpen ? (
        <Pressable
          testID="map-sheet-backdrop"
          accessibilityRole="button"
          accessibilityLabel="Cerrar ficha"
          onPress={closeSheets}
          className="absolute inset-0"
        />
      ) : null}

      <IncidentMapGroupSheet
        incidents={selectedIncidentGroup}
        thumbnailUrlById={groupThumbnails.thumbnailUrlById}
        isLoadingThumbnails={groupThumbnails.isLoading}
        onSelectIncident={handleSelectIncidentFromGroup}
        onClose={() => setSelectedIncidentGroup(null)}
        bottomOffset={sheetBottomOffset}
      />

      <IncidentMapSheet
        incident={selectedIncident}
        detail={detail}
        onClose={() => setSelectedIncident(null)}
        bottomOffset={sheetBottomOffset}
        enterDelayMs={isIncidentFromGroup ? GROUP_SHEET_EXIT_DURATION_MS : 0}
      />
    </View>
  );
}
