import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';

export interface InlineNoticeProps {
  message: string;
  // Contenido opcional bajo el mensaje (p. ej. un botón de reintentar).
  children?: ReactNode;
  className?: string;
  testID?: string;
}

// Aviso de error dentro de un formulario o pantalla: fondo rojo suave, icono de
// alerta y el mensaje en el color de error del tema.
export function InlineNotice({ message, children, className, testID }: InlineNoticeProps) {
  const theme = useTheme();
  const extraClass = className ? ` ${className}` : '';

  return (
    <View testID={testID} className={`gap-3 rounded-control bg-danger/10 px-4 py-3${extraClass}`}>
      <View className="flex-row items-start gap-2">
        {/* Icono decorativo: el mensaje ya describe el error. El color del icono es una prop */}
        <MaterialIcons
          name="error-outline"
          size={18}
          color={theme.error}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
        <ThemedText type="small" themeColor="error" className="flex-1">
          {message}
        </ThemedText>
      </View>
      {children}
    </View>
  );
}
