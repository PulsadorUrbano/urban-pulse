import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { CategoryPicker } from '@/components/category-picker';
import { InlineNotice } from '@/components/inline-notice';
import { LOCATION_TOGGLE_SIZE, LocationToggle } from '@/components/location-toggle';
import { PhotoPicker } from '@/components/photo-picker';
import { PrimaryButton } from '@/components/primary-button';
import { FIELD_CONTAINER_CLASSES, TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useCategories } from '@/hooks/use-categories';
import { useCreateIncident } from '@/hooks/use-create-incident';
import { useIncidentLocationSubmit } from '@/hooks/use-incident-location-submit';
import { useLocationPreference } from '@/hooks/use-location-preference';
import { usePhotoAttachment } from '@/hooks/use-photo-attachment';
import { useSession } from '@/hooks/use-session';
import { useTheme } from '@/hooks/use-theme';
import { DEFAULT_INCIDENT_STATUS } from '@/types/incident';
import { confirmAction } from '@/utils/confirm-action';
import {
  INCIDENT_DESCRIPTION_MAX_LENGTH,
  INCIDENT_TITLE_MAX_LENGTH,
  getIncidentWarnings,
  hasValidationErrors,
  validateIncidentInput,
  type IncidentValidationErrors,
} from '@/utils/incident-validator';

export default function NewIncidentScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { user, token, isRestoringSession } = useSession();
  const { isSubmitting, errorMessage, submitIncident, uploadPendingImages } = useCreateIncident(
    user?.civicId ?? null,
    token,
  );
  const { isLocationEnabled, toggleLocation } = useLocationPreference();
  const {
    selectedPhotoUris,
    isProcessingPhoto,
    errorMessage: photoErrorMessage,
    attachPhotoFromCamera,
    attachPhotoFromLibrary,
    removePhoto,
  } = usePhotoAttachment();
  const {
    categories,
    isLoading: isCategoriesLoading,
    errorMessage: categoriesErrorMessage,
  } = useCategories();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<IncidentValidationErrors>({});

  const {
    isResolvingLocation,
    backendFallbackNotice,
    submitErrorMessage,
    createdIncident,
    imagesUploadErrorMessage,
    isRetryingImageUpload,
    startSubmit,
    retryImageUpload,
  } = useIncidentLocationSubmit({
    isLocationEnabled,
    title,
    description,
    categoryId: selectedCategoryId,
    selectedPhotoUris,
    submitIncident,
    uploadPendingImages,
  });

  // Sin sesión activa (y ya resuelta) esta pantalla no es alcanzable: mismo
  // guard que ya usa HomeScreen/MyIncidentsScreen. Se coloca tras llamar a
  // todos los hooks de arriba para no romper las reglas de hooks.
  if (!isRestoringSession && !user) {
    return <Redirect href="/login" />;
  }

  // No se permite enviar mientras se resuelve la ubicación, se persiste la
  // incidencia o se está guardando una foto adjunta.
  const isSubmitDisabled = isSubmitting || isResolvingLocation || isProcessingPhoto;

  // Selecciona una categoría del catálogo.
  const handleSelectCategory = (categoryId: string) => {
    setSelectedCategoryId(categoryId);
  };

  // Deselecciona la categoría (es opcional: se puede enviar sin ella).
  const clearCategory = () => {
    setSelectedCategoryId(null);
  };

  // Valida el formulario (título, descripción, categoría y ubicación) y pide un
  // único consentimiento si falta la descripción; sin avisos, envía directamente.
  const handleSubmit = () => {
    const errors = validateIncidentInput({
      title,
      description,
      categoryId: selectedCategoryId,
      isLocationEnabled,
    });
    setValidationErrors(errors);

    if (hasValidationErrors(errors)) {
      return;
    }

    const warnings = getIncidentWarnings({ description });
    if (warnings.length === 0) {
      startSubmit();
      return;
    }

    const warningsMessage = warnings.map((warning) => `• ${warning.message}`).join('\n\n');

    // En web se usa window.confirm porque Alert.alert es un no-op en react-native-web
    confirmAction({
      title: '¿Enviar de todas formas?',
      message: warningsMessage,
      cancel: { text: 'Cancelar', onPress: () => {} },
      confirm: { text: 'Enviar de todas formas', style: 'destructive', onPress: startSubmit },
    });
  };

  // Estado de confirmación: se muestra tras un registro correcto.
  if (createdIncident) {
    return (
      <ThemedView className="flex-1 flex-row justify-center">
        <SafeAreaView className="flex-1 w-full" edges={['bottom', 'left', 'right']}>
          <View className="w-full max-w-[800px] flex-1 items-center justify-center gap-4 self-center px-6">
            {/* Icono decorativo de confirmación; el título ya lo anuncia */}
            <MaterialIcons
              name="check-circle"
              size={72}
              color={theme.brand}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <ThemedText type="subtitle" className="text-center">
              Incidencia registrada
            </ThemedText>
            <ThemedText className="text-center" themeColor="textSecondary">
              Tu incidencia se registró correctamente con estado{' '}
              <ThemedText type="smallBold">{DEFAULT_INCIDENT_STATUS}</ThemedText>.
            </ThemedText>

            {imagesUploadErrorMessage ? (
              <InlineNotice message={imagesUploadErrorMessage} className="self-stretch">
                <PrimaryButton
                  label="Reintentar subida de fotos"
                  accessibilityLabel="Reintentar subida de fotos"
                  variant="secondary"
                  disabled={isRetryingImageUpload}
                  isLoading={isRetryingImageUpload}
                  onPress={retryImageUpload}
                />
              </InlineNotice>
            ) : null}

            {backendFallbackNotice ? (
              <InlineNotice message={backendFallbackNotice} className="self-stretch" />
            ) : null}

            <PrimaryButton
              label="Volver"
              accessibilityLabel="Volver al inicio"
              onPress={() => router.back()}
              className="self-stretch"
            />
          </View>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView className="flex-1 flex-row justify-center">
      <SafeAreaView className="flex-1 w-full" edges={['bottom', 'left', 'right']}>
        <ScrollView
          contentContainerClassName="w-full max-w-[800px] gap-4 self-center px-6 pt-6"
          contentContainerStyle={{
            // Reserva la altura del footer fijo para que no tape el contenido al
            // final del scroll: paddings verticales del footer (más un margen) y la altura de
            // su fila (el toggle de ubicación, LOCATION_TOGGLE_SIZE, es el
            // elemento más alto).
            paddingBottom: insets.bottom + Spacing.three * 2 + LOCATION_TOGGLE_SIZE,
          }}
          keyboardShouldPersistTaps="handled">
          <ThemedText type="small" themeColor="textSecondary">
            Describe la incidencia urbana. El título y la ubicación son obligatorios; la
            categoría y la descripción son opcionales, aunque recomendables.
          </ThemedText>

          <Card className="gap-4">
            <ThemedText type="smallBold" themeColor="textSecondary" className="uppercase tracking-wide">
              Detalles
            </ThemedText>

            <View className="gap-2">
              <ThemedText type="smallBold">Título</ThemedText>
              <TextField
                accessibilityLabel="Título de la incidencia"
                value={title}
                onChangeText={setTitle}
                placeholder="Ej. Bache en la calle principal"
                maxLength={INCIDENT_TITLE_MAX_LENGTH}
              />
              {validationErrors.title ? (
                <ThemedText type="small" themeColor="error">
                  {validationErrors.title}
                </ThemedText>
              ) : null}
            </View>

            <View className="gap-2">
              <ThemedText type="smallBold">Descripción</ThemedText>
              <View className={`overflow-hidden ${FIELD_CONTAINER_CLASSES}`}>
                <TextInput
                  accessibilityLabel="Descripción de la incidencia"
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Explica qué ocurre, desde cuándo y cualquier detalle útil."
                  // El color del placeholder es una prop (no un estilo): se lee del tema
                  placeholderTextColor={theme.textSecondary}
                  multiline
                  numberOfLines={6}
                  maxLength={INCIDENT_DESCRIPTION_MAX_LENGTH}
                  className="min-h-[120px] px-4 py-3.5 text-base text-foreground"
                  // `textAlignVertical` no tiene clase en NativeWind (alinea el
                  // texto arriba en Android): se mantiene en `style`.
                  style={{ textAlignVertical: 'top' }}
                />
                {/* La categoría vive en la esquina inferior del campo de descripción. */}
                <View className="flex-row justify-end px-2 pb-2">
                  <CategoryPicker
                    categories={categories}
                    selectedCategoryId={selectedCategoryId}
                    isLoading={isCategoriesLoading}
                    errorMessage={categoriesErrorMessage}
                    onSelectCategory={handleSelectCategory}
                    onClear={clearCategory}
                  />
                </View>
              </View>

              {validationErrors.description ? (
                <ThemedText type="small" themeColor="error">
                  {validationErrors.description}
                </ThemedText>
              ) : null}

              {validationErrors.category ? (
                <ThemedText type="small" themeColor="error">
                  {validationErrors.category}
                </ThemedText>
              ) : null}
            </View>
          </Card>

          {/* Sección de fotos: adjuntos opcionales para la incidencia. */}
          <Card className="gap-3">
            <ThemedText type="smallBold" themeColor="textSecondary" className="uppercase tracking-wide">
              {selectedPhotoUris.length > 0
                ? `Imágenes subidas (${selectedPhotoUris.length}):`
                : 'Fotos'}
            </ThemedText>
            <PhotoPicker
              selectedPhotoUris={selectedPhotoUris}
              isProcessingPhoto={isProcessingPhoto}
              errorMessage={photoErrorMessage}
              onAttachFromCamera={attachPhotoFromCamera}
              onAttachFromLibrary={attachPhotoFromLibrary}
              onRemovePhoto={removePhoto}
              disabled={isSubmitting || isResolvingLocation}
            />
          </Card>

          {validationErrors.location ? (
            <InlineNotice message={validationErrors.location} />
          ) : null}

          {errorMessage ? (
            <InlineNotice message={errorMessage} />
          ) : null}

          {submitErrorMessage ? (
            <InlineNotice message={submitErrorMessage} />
          ) : null}
        </ScrollView>

        {/* Footer fijo en fila: botón Enviar a la izquierda (flex-1, nunca
            solapa al toggle) y el toggle de ubicación a su derecha, ambos
            centrados verticalmente y separados por gap-2. */}
        <View
          className="z-10 flex-row items-center gap-2 border-t border-border bg-surface px-6 pt-3"
          style={[
            { paddingBottom: insets.bottom + Spacing.three },
            // NativeWind no tiene clase para `elevation` (capa en Android); se
            // mantiene en `style` junto al `z-10` para que el footer quede encima.
            { elevation: 10 },
          ]}>
          <PrimaryButton
            label="Enviar"
            accessibilityLabel="Enviar incidencia"
            disabled={isSubmitDisabled}
            isLoading={isSubmitting || isResolvingLocation}
            onPress={handleSubmit}
            className="flex-1"
          />

          {/* Toggle de ubicación dentro del footer (componente normal, sin
              posicionamiento absoluto). */}
          <LocationToggle
            isLocationEnabled={isLocationEnabled}
            onToggle={toggleLocation}
            disabled={isSubmitDisabled}
          />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}
