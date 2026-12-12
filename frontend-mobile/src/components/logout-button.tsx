import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

export interface LogoutButtonProps {
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

export const LOGOUT_BUTTON_SIZE = 44;
const LOGOUT_ICON_SIZE = 22;

// Botón circular discreto para cerrar sesión: superficie del tema con sombra
// suave, al ser un control secundario que no debe competir con el botón principal.
// Su tamaño (clases `h-11 w-11` = 44dp) debe coincidir con LOGOUT_BUTTON_SIZE.
export function LogoutButton({ onPress, style }: LogoutButtonProps) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Cerrar sesión"
      onPress={onPress}
      className="h-11 w-11 items-center justify-center rounded-full bg-surface shadow-md active:opacity-70"
      style={style}>
      {/* El icono no admite `className` para el color: se lee del tema */}
      <MaterialIcons name="logout" size={LOGOUT_ICON_SIZE} color={theme.text} />
    </Pressable>
  );
}
