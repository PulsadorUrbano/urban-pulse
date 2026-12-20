import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

// `default`: sobre la hoja; `overlay`: encima de una foto (fondo oscuro translúcido);
// `badge`: pequeño y del color de la categoría, montado sobre el borde de un CategoryFrame.
export type SheetCloseButtonVariant = 'default' | 'overlay' | 'badge';

export interface SheetCloseButtonProps {
  onPress: () => void;
  variant?: SheetCloseButtonVariant;
  // Color de fondo de la variante `badge` (el de la categoría).
  badgeColor?: string;
}

// Icono blanco sobre fondos oscuros o de color, legible sobre cualquier foto o categoría.
const LIGHT_ICON_COLOR = '#FFFFFF';

const VARIANT_CLASSES: Record<SheetCloseButtonVariant, string> = {
  default: 'h-8 w-8 bg-element',
  overlay: 'h-8 w-8 bg-black/45',
  // Mismo alto que el badge de categoría (24 px) para que ambos queden alineados.
  badge: 'h-6 w-6',
};

// Botón redondo para cerrar una hoja inferior.
export function SheetCloseButton({ onPress, variant = 'default', badgeColor }: SheetCloseButtonProps) {
  const theme = useTheme();
  const isBadge = variant === 'badge';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Cerrar"
      onPress={onPress}
      hitSlop={8}
      className={`items-center justify-center rounded-full active:opacity-70 ${VARIANT_CLASSES[variant]}`}
      // El color de la categoría es dinámico: va en `style`.
      style={isBadge && badgeColor ? { backgroundColor: badgeColor } : undefined}>
      {/* El color del icono es una prop: se lee del tema */}
      <MaterialIcons
        name="close"
        size={isBadge ? 16 : 18}
        color={variant === 'default' ? theme.text : LIGHT_ICON_COLOR}
      />
    </Pressable>
  );
}
