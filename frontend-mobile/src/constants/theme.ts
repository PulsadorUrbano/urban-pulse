/**
 * Colores de la app para modo claro y oscuro.
 * La paleta vive en `palette.js` (única fuente de verdad) y se aplica con clases de NativeWind
 * (`bg-surface`, `text-muted`…). Estos valores en JS son solo para props que no admiten
 * `className` (p. ej. colores de las pestañas nativas o de `ActivityIndicator`).
 */

import '@/global.css';

import { Platform } from 'react-native';

import { palette } from '@/constants/palette';
import { type IncidentStatus } from '@/types/incident';
import { type PasswordStrengthLevel } from '@/utils/password-strength';

// Construye los colores de un esquema conservando las claves que ya usaba la app.
function buildSchemeColors(scheme: 'light' | 'dark') {
  const schemeColors = palette[scheme];
  return {
    text: schemeColors.foreground,
    background: schemeColors.background,
    backgroundElement: schemeColors.element,
    backgroundSelected: schemeColors.selected,
    textSecondary: schemeColors.muted,
    error: schemeColors.danger,
    surface: schemeColors.surface,
    border: schemeColors.border,
    brand: schemeColors.brand,
    brandForeground: schemeColors['brand-foreground'],
  };
}

export const Colors = {
  light: buildSchemeColors('light'),
  dark: buildSchemeColors('dark'),
} as const;

// Paleta fija por estado de incidencia (no depende del tema claro/oscuro).
export const IncidentStatusColors: Record<IncidentStatus, string> = {
  reported: '#6b7280', // gris: recién reportada, sin revisar todavía
  validated: '#2563eb', // azul: confirmada por el ayuntamiento
  rejected: '#dc2626', // rojo: descartada
  assigned: '#4f46e5', // índigo: asignada a un equipo/técnico
  in_progress: '#d97706', // ámbar: en curso de resolución
  resolved: '#16a34a', // verde: resuelta
  reopened: '#9333ea', // morado: reabierta tras una resolución previa
  closed: '#334155', // gris pizarra: cerrada definitivamente
};

// Paleta fija por nivel de fortaleza de contraseña.
export const PasswordStrengthColors: Record<PasswordStrengthLevel, string> = {
  invalid: '#d92d20',
  acceptable: '#d97706',
  strong: '#16a34a',
};

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
