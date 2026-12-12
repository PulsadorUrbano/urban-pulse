import { Text, type TextProps } from 'react-native';

import { Fonts, ThemeColor } from '@/constants/theme';

export type ThemedTextType =
  | 'default'
  | 'title'
  | 'small'
  | 'smallBold'
  | 'subtitle'
  | 'link'
  | 'serifTitle';

export type ThemedTextProps = TextProps & {
  type?: ThemedTextType;
  themeColor?: ThemeColor;
};

// Tipografía de cada variante con clases de NativeWind (mismos tamaños que antes del rediseño).
export const TEXT_TYPE_CLASSES: Record<ThemedTextType, string> = {
  default: 'text-base font-medium',
  title: 'text-[48px] leading-[52px] font-semibold',
  small: 'text-sm font-medium',
  smallBold: 'text-sm font-bold',
  subtitle: 'text-[32px] leading-[44px] font-semibold',
  link: 'text-sm leading-[30px]',
  serifTitle: 'text-[40px] leading-[60px] font-medium android:font-bold',
};

// Clase de color de texto para cada token del tema (las variables CSS resuelven claro/oscuro).
export const TEXT_COLOR_CLASSES: Record<ThemeColor, string> = {
  text: 'text-foreground',
  textSecondary: 'text-muted',
  error: 'text-danger',
  brand: 'text-brand',
  brandForeground: 'text-brand-foreground',
  background: 'text-background',
  surface: 'text-surface',
  backgroundElement: 'text-element',
  backgroundSelected: 'text-selected',
  border: 'text-border',
};

// La fuente serif depende de la plataforma (ver `Fonts`), así que va por `style`;
// es la fuente del saludo con animación typewriter de la pantalla de inicio.
const SERIF_FONT_STYLE = { fontFamily: Fonts.serif };

export function ThemedText({
  style,
  className,
  type = 'default',
  themeColor = 'text',
  ...rest
}: ThemedTextProps) {
  const extraClass = className ? ` ${className}` : '';

  return (
    <Text
      className={`${TEXT_TYPE_CLASSES[type]} ${TEXT_COLOR_CLASSES[themeColor]}${extraClass}`}
      // El `style` del consumidor va al final para que tenga prioridad sobre las clases
      style={type === 'serifTitle' ? [SERIF_FONT_STYLE, style] : style}
      {...rest}
    />
  );
}
