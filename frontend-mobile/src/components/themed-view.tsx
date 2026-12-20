import { View, type ViewProps } from 'react-native';

import { ThemeColor } from '@/constants/theme';

export type ThemedViewProps = ViewProps & {
  type?: ThemeColor;
};

// Clase de fondo para cada token del tema (las variables CSS resuelven claro/oscuro).
export const BACKGROUND_COLOR_CLASSES: Record<ThemeColor, string> = {
  background: 'bg-background',
  surface: 'bg-surface',
  backgroundElement: 'bg-element',
  backgroundSelected: 'bg-selected',
  border: 'bg-border',
  brand: 'bg-brand',
  brandForeground: 'bg-brand-foreground',
  text: 'bg-foreground',
  textSecondary: 'bg-muted',
  error: 'bg-danger',
};

export function ThemedView({ className, type = 'background', ...otherProps }: ThemedViewProps) {
  const extraClass = className ? ` ${className}` : '';

  return <View className={`${BACKGROUND_COLOR_CLASSES[type]}${extraClass}`} {...otherProps} />;
}
