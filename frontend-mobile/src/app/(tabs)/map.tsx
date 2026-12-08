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
import { LocateMeButton } from '@/components/locate-me-button';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { BottomTabInset } from '@/constants/theme';
import { useCategories } from '@/hooks/use-categories';
import { useIncidentGroupThumbnails } from '@/hooks/use-incident-group-thumbnails';
import { useIncidentMapDetail } from '@/hooks/use-incident-map-detail';
import { useIncidentMapFilters } from '@/hooks/use-incident-map-filters';
import { useMapIncidents } from '@/hooks/use-map-incidents';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import type { MapIncident } from '@/types/incident-map';
import type { LocationCoordinates } from '@/types/location';

// Separación entre los controles flotantes y la tab bar.
const FLOATING_MARGIN = 16;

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
  const { age, categoryIds, setAge, toggleCategory, clearCategories, filteredIncidents } =
    useIncidentMapFilters(incidents);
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

  // Cierra la ficha o la lista abierta (al tocar fuera de ellas).
  const closeSheets = () => {
    setSelectedIncident(null);
    setSelectedIncidentGroup(null);
  };

  // Mismo guard de sesión que HomeScreen y MyIncidentsScreen.
  if (!isRestoringSession && !user) {
    return <Redirect href="/login" />;
  }

  const isMapEmpty = !isLoading && !errorMessage && filteredIncidents.length === 0;
  // Las fichas flotan justo encima de la tab bar, que en iOS es translúcida y se
  // suma a la zona segura inferior; así no queda mapa «colándose» por debajo.
  const sheetBottomOffset = BottomTabInset + insets.bottom + FLOATING_MARGIN;
  const isAnySheetOpen = selectedIncident !== null || selectedIncidentGroup !== null;

  return (
    <View className="flex-1">
      <IncidentMap
        incidents={filteredIncidents}
        onSelectIncident={handleSelectIncident}
        onSelectIncidentGroup={handleSelectIncidentGroup}
        focusCoordinates={focusCoordinates}
      />

      {/* Capa superior: `box-none` deja pasar los toques al mapa fuera de los controles. */}
      <SafeAreaView edges={['top']} pointerEvents="box-none" className="absolute inset-x-0 top-0">
        <View pointerEvents="box-none" className="gap-2 pt-2">
          <IncidentMapFilterBar
            age={age}
            onAgeChange={setAge}
            categories={categories}
            selectedCategoryIds={categoryIds}
            onToggleCategory={toggleCategory}
            onClearCategories={clearCategories}
          />

          {backendFallbackNotice ? (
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

      {/* Botón de mi ubicación sobre la tab bar. Con una hoja abierta quedaría
          tapado, así que se oculta. */}
      {!isAnySheetOpen ? (
        <View
          testID="map-floating-controls"
          pointerEvents="box-none"
          className="absolute right-4"
          style={{ bottom: BottomTabInset + FLOATING_MARGIN }}>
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
