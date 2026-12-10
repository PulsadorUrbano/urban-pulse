import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

export interface ZenModeToggleProps {
  isZenModeEnabled: boolean;
  onToggle: () => void;
}

// Botón redondo flotante que activa o desactiva el modo zen del mapa (sin
// controles a la vista). Activado se rellena con el color de marca.
export function ZenModeToggle({ isZenModeEnabled, onToggle }: ZenModeToggleProps) {
  const theme = useTheme();

  return (
    <Pressable
      testID="zen-mode-toggle"
      accessibilityRole="switch"
      accessibilityLabel="Modo zen"
      accessibilityHint="Oculta los filtros del mapa; se filtra manteniendo pulsado un círculo"
      accessibilityState={{ checked: isZenModeEnabled }}
      onPress={onToggle}
      hitSlop={4}
      className={`h-10 w-10 items-center justify-center rounded-full shadow-md active:opacity-70 ${
        isZenModeEnabled ? 'bg-brand' : 'bg-surface'
      }`}>
      {/* El color del icono es una prop: se lee del tema */}
      <MaterialIcons
        name="self-improvement"
        size={22}
        color={isZenModeEnabled ? theme.brandForeground : theme.brand}
      />
    </Pressable>
  );
}
