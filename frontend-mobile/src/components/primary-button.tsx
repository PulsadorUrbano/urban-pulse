import { ActivityIndicator, Pressable, View, type AccessibilityState } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export type PrimaryButtonVariant = 'primary' | 'secondary';

export interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  isLoading?: boolean;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  // Clases extra para el contenedor pulsable (p. ej. `flex-1` dentro de una fila).
  className?: string;
  // `primary`: acción principal con el color de marca; `secondary`: acción neutra.
  variant?: PrimaryButtonVariant;
}

const VARIANT_BACKGROUND_CLASSES: Record<PrimaryButtonVariant, string> = {
  primary: 'bg-brand',
  secondary: 'bg-element',
};

// Botón de acción de la app. Los colores salen de los tokens del tema, así que
// se adaptan solos al modo claro u oscuro.
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  isLoading = false,
  accessibilityLabel,
  accessibilityState,
  className,
  variant = 'primary',
}: PrimaryButtonProps) {
  const theme = useTheme();
  const disabledClass = disabled ? ' opacity-70' : '';
  const extraClass = className ? ` ${className}` : '';
  const isPrimary = variant === 'primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      className={`rounded-control active:opacity-70${disabledClass}${extraClass}`}>
      <View
        className={`items-center justify-center rounded-control px-6 py-4 ${VARIANT_BACKGROUND_CLASSES[variant]}`}>
        {isLoading ? (
          // `ActivityIndicator` no admite `className` para el color: se lee del tema
          <ActivityIndicator color={isPrimary ? theme.brandForeground : theme.text} />
        ) : (
          <ThemedText type="smallBold" themeColor={isPrimary ? 'brandForeground' : 'text'}>
            {label}
          </ThemedText>
        )}
      </View>
    </Pressable>
  );
}
