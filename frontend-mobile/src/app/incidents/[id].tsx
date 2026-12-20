import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { CategoryChip } from '@/components/category-chip';
import { IncidentPhotoViewer } from '@/components/incident-photo-viewer';
import { IncidentTrackingSummary } from '@/components/incident-tracking-summary';
import { IncidentTrackingTimeline } from '@/components/incident-tracking-timeline';
import { InlineNotice } from '@/components/inline-notice';
import { PrimaryButton } from '@/components/primary-button';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useIncidentDetail } from '@/hooks/use-incident-detail';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';

// Clases de los títulos de sección de las tarjetas (como en crear incidencia).
const SECTION_TITLE_CLASSES = 'uppercase tracking-wide';

export default function IncidentDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useSession();
  const theme = useTheme();
  const { incident, isLoading, errorMessage, isNotFound, backendFallbackNotice, reload } =
    useIncidentDetail(id, token);

  return (
    <ThemedView className="flex-1 flex-row justify-center">
      <SafeAreaView className="w-full flex-1" edges={['bottom', 'left', 'right']}>
        <ScrollView contentContainerClassName="w-full max-w-[800px] gap-4 self-center px-6 pb-8 pt-6">
          {/* Aviso de fallback a mock: siempre visible cuando aplica, sin
              importar el resto del estado (carga, error, contenido). */}
          {backendFallbackNotice ? <InlineNotice message={backendFallbackNotice} /> : null}

          {/* Cargando: solo mientras todavía no hay ninguna incidencia resuelta. */}
          {isLoading && !incident ? (
            <View className="items-center justify-center py-10">
              {/* `ActivityIndicator` no admite `className` para el color: se lee del tema */}
              <ActivityIndicator color={theme.brand} />
            </View>
          ) : null}

          {/* No encontrado (404 real o del mock): estado explícito, sin reintento,
              solo ofrece volver a la pantalla anterior. */}
          {isNotFound ? (
            <Card testID="incident-detail-not-found" className="items-center gap-4 px-6 py-8">
              {/* Icono decorativo: el texto ya explica el estado */}
              <MaterialIcons
                name="search-off"
                size={40}
                color={theme.textSecondary}
                accessibilityElementsHidden
                importantForAccessibility="no"
              />
              <ThemedText className="text-center" themeColor="textSecondary">
                Esta incidencia no existe o ya no está disponible.
              </ThemedText>
              <PrimaryButton label="Volver" onPress={() => router.back()} className="self-stretch" />
            </Card>
          ) : null}

          {/* Error genérico (conexión o respuesta no-404): ofrece reintentar. */}
          {errorMessage && !isNotFound ? (
            <InlineNotice message={errorMessage}>
              <PrimaryButton label="Reintentar" variant="secondary" onPress={reload} />
            </InlineNotice>
          ) : null}

          {/* Contenido completo de la incidencia, una vez resuelta. */}
          {incident ? (
            <View className="gap-4">
              <IncidentPhotoViewer images={incident.images} />

              <View className="gap-3">
                <ThemedText type="subtitle">{incident.title}</ThemedText>
                <CategoryChip categoryName={incident.category} />
              </View>

              <IncidentTrackingSummary status={incident.status} />

              <Card className="gap-2">
                <ThemedText type="smallBold" themeColor="textSecondary" className={SECTION_TITLE_CLASSES}>
                  Descripción
                </ThemedText>
                <ThemedText themeColor={incident.description ? 'text' : 'textSecondary'}>
                  {incident.description ?? 'Sin descripción'}
                </ThemedText>
              </Card>

              <Card className="gap-3">
                <ThemedText type="smallBold" themeColor="textSecondary" className={SECTION_TITLE_CLASSES}>
                  Seguimiento
                </ThemedText>
                <IncidentTrackingTimeline status={incident.status} createdAt={incident.createdAt} />
              </Card>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}
