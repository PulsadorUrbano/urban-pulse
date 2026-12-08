import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { IncidentListItem } from '@/components/incident-list-item';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useMyIncidents } from '@/hooks/use-my-incidents';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import type { IncidentSummary } from '@/types/incident';

export default function MyIncidentsScreen() {
  // Los hooks se llaman siempre antes de cualquier return condicional, igual
  // que en HomeScreen: el guard de sesión de abajo no puede saltarse esto.
  const { user, token, isRestoringSession } = useSession();
  const theme = useTheme();
  const { incidents, isLoading, errorMessage, backendFallbackNotice, reload } = useMyIncidents(
    user?.civicId ?? null,
    token,
  );

  // Las tabs de Expo Router no desmontan esta pantalla al navegar a
  // "incidents/new" y volver; sin este efecto, el listado quedaba obsoleto
  // tras crear una incidencia porque `useMyIncidents` solo recarga al montar.
  // La pantalla nace ya enfocada, así que el primer foco se ignora (el
  // `useEffect` interno del hook ya dispara esa carga inicial) y solo los
  // reenfoques posteriores fuerzan un `reload()`, evitando una petición duplicada.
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

  // Sin sesión activa (y ya resuelta) la tab nunca es alcanzable: mismo guard
  // que ya usa HomeScreen.
  if (!isRestoringSession && !user) {
    return <Redirect href="/login" />;
  }

  // Navega al detalle de la incidencia pulsada; la lista no construye la URL
  // ella misma, delega en el handler de la pantalla.
  const handlePressIncident = (id: string) => {
    router.push(`/incidents/${id}`);
  };

  const renderIncidentItem = ({ item }: { item: IncidentSummary }) => (
    <IncidentListItem incident={item} onPress={handlePressIncident} />
  );

  return (
    <ThemedView className="flex-1 flex-row justify-center">
      <SafeAreaView className="w-full max-w-[800px] flex-1">
        <View className="flex-1 gap-4 px-6 pt-6">
          <ThemedText type="subtitle">Mis incidencias</ThemedText>

          {backendFallbackNotice ? (
            <Card>
              <ThemedText type="small" themeColor="error" className="text-center">
                {backendFallbackNotice}
              </ThemedText>
            </Card>
          ) : null}

          {isLoading && incidents.length === 0 ? (
            <View className="flex-1 items-center justify-center">
              {/* `ActivityIndicator` no admite `className` para el color: se lee del tema */}
              <ActivityIndicator color={theme.brand} />
            </View>
          ) : errorMessage ? (
            <View className="flex-1 items-center justify-center gap-4">
              <ThemedText type="small" themeColor="error" className="text-center">
                {errorMessage}
              </ThemedText>
              <PrimaryButton label="Reintentar" variant="secondary" onPress={reload} />
            </View>
          ) : incidents.length === 0 ? (
            <View className="flex-1 items-center justify-center">
              <Card testID="my-incidents-empty-state" className="items-center gap-3 px-6 py-8">
                {/* Icono decorativo: el texto ya explica el estado vacío */}
                <MaterialIcons
                  name="inbox"
                  size={40}
                  color={theme.textSecondary}
                  accessibilityElementsHidden
                  importantForAccessibility="no"
                />
                <ThemedText themeColor="textSecondary" className="text-center">
                  Todavía no has registrado ninguna incidencia.
                </ThemedText>
              </Card>
            </View>
          ) : (
            <FlatList
              data={incidents}
              keyExtractor={(incident) => incident.id}
              renderItem={renderIncidentItem}
              // Margen horizontal mínimo para que no se recorte la sombra de las tarjetas
              contentContainerClassName="gap-3 px-1 pb-6"
            />
          )}
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}
