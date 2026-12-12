import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated as RNAnimated, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';
import type { ZenWheelOption } from '@/types/zen-mode';
import { getWheelOptionOffset } from '@/utils/map/radial-selection';

type MaterialIconName = keyof typeof MaterialIcons.glyphMap;

// Lado de la opción en el que aparece su nombre: hacia fuera del abanico y sin
// tapar las opciones vecinas.
type LabelPlacement = 'above' | 'left';

interface WheelOptionConfig {
  option: ZenWheelOption;
  label: string;
  icon: MaterialIconName;
  labelPlacement: LabelPlacement;
}

// Opciones del abanico, de arriba hacia la izquierda (ángulos en radial-selection).
export const ZEN_WHEEL_OPTIONS: readonly WheelOptionConfig[] = [
  { option: 'category', label: 'Categoría', icon: 'category', labelPlacement: 'above' },
  { option: 'age', label: 'Antigüedad', icon: 'schedule', labelPlacement: 'left' },
  { option: 'clear', label: 'Limpiar filtros', icon: 'filter-alt-off', labelPlacement: 'left' },
  { option: 'exit', label: 'Salir del modo zen', icon: 'exit-to-app', labelPlacement: 'left' },
];

// Distancia entre el centro del circulito y el de cada opción, y tamaño de estas.
export const ZEN_WHEEL_RADIUS = 125;
const OPTION_SIZE = 52;
// Escala de la opción señalada por el dedo.
export const HIGHLIGHTED_OPTION_SCALE = 1.2;
// Píldora con el nombre de la opción señalada, pegada a ella.
const LABEL_WIDTH = 180;
const LABEL_HEIGHT = 32;
// Hueco entre la opción (ya agrandada) y su nombre.
const LABEL_GAP = 12;
// Pista sin opción señalada: por fuera del abanico, en su diagonal.
const IDLE_LABEL_DISTANCE = ZEN_WHEEL_RADIUS + 64;
export const ZEN_WHEEL_IDLE_LABEL = 'Desliza hacia una opción';

// Posición del contenedor del nombre respecto al centro del circulito: encima de
// la opción (centrado) o a su izquierda (alineado a la derecha).
export function getWheelLabelPosition(config: WheelOptionConfig) {
  const offset = getWheelOptionOffset(config.option, ZEN_WHEEL_RADIUS);
  const halfOption = (OPTION_SIZE * HIGHLIGHTED_OPTION_SCALE) / 2;
  if (config.labelPlacement === 'above') {
    return {
      left: offset.x - LABEL_WIDTH / 2,
      top: offset.y - halfOption - LABEL_GAP - LABEL_HEIGHT,
      alignItems: 'center' as const,
    };
  }
  return {
    left: offset.x - halfOption - LABEL_GAP - LABEL_WIDTH,
    top: offset.y - LABEL_HEIGHT / 2,
    alignItems: 'flex-end' as const,
  };
}

interface WheelLabelProps {
  text: string;
  isHighlighted: boolean;
}

// Píldora de texto: de marca con la opción señalada, oscura con la pista.
function WheelLabel({ text, isHighlighted }: WheelLabelProps) {
  return (
    <View
      testID="zen-filter-wheel-label"
      className={`rounded-full px-3 py-1.5 ${isHighlighted ? 'bg-brand' : 'bg-black/60'}`}>
      {/* Texto claro sobre la píldora oscura o de marca */}
      <Text
        numberOfLines={1}
        className={`text-sm font-semibold ${isHighlighted ? 'text-brand-foreground' : 'text-white'}`}>
        {text}
      </Text>
    </View>
  );
}

interface WheelOptionProps {
  config: WheelOptionConfig;
  isHighlighted: boolean;
  shouldReduceMotion: boolean;
}

// Opción del abanico: círculo con icono. La señalada crece y se rellena con el
// color de marca.
function WheelOption({ config, isHighlighted, shouldReduceMotion }: WheelOptionProps) {
  const theme = useTheme();
  // Se crea una sola vez (leer un ref durante el render no se permite).
  const [scale] = useState(() => new RNAnimated.Value(1));
  const offset = getWheelOptionOffset(config.option, ZEN_WHEEL_RADIUS);

  useEffect(() => {
    const targetScale = isHighlighted ? HIGHLIGHTED_OPTION_SCALE : 1;
    if (shouldReduceMotion) {
      scale.setValue(targetScale);
      return;
    }
    RNAnimated.spring(scale, {
      toValue: targetScale,
      friction: 6,
      tension: 220,
      useNativeDriver: true,
    }).start();
  }, [isHighlighted, shouldReduceMotion, scale]);

  return (
    // RNAnimated.View no está registrado en css-interop: la posición (calculada
    // a partir del ángulo de la opción) y la escala van en `style`.
    <RNAnimated.View
      testID={`zen-wheel-option-${config.option}`}
      style={[
        styles.option,
        {
          left: offset.x - OPTION_SIZE / 2,
          top: offset.y - OPTION_SIZE / 2,
          transform: [{ scale }],
        },
      ]}>
      <View
        testID={`zen-wheel-option-${config.option}-circle`}
        className={`flex-1 items-center justify-center rounded-full shadow-lg ${
          isHighlighted ? 'bg-brand' : 'bg-surface'
        }`}>
        {/* El color del icono es una prop: se lee del tema */}
        <MaterialIcons
          name={config.icon}
          size={24}
          color={isHighlighted ? theme.brandForeground : theme.brand}
        />
      </View>
    </RNAnimated.View>
  );
}

export interface ZenFilterWheelProps {
  highlightedOption: ZenWheelOption | null;
  // Centro del circulito medido desde el borde derecho e inferior de la pantalla.
  anchorRight: number;
  anchorBottom: number;
}

// Rueda de filtros del modo zen: un abanico alrededor del propio circulito que
// aparece mientras se mantiene pulsado. Solo es visual (no recibe toques);
// VoiceOver usa las acciones de accesibilidad del circulito.
export function ZenFilterWheel({ highlightedOption, anchorRight, anchorBottom }: ZenFilterWheelProps) {
  const [shouldReduceMotion, setShouldReduceMotion] = useState(false);
  const highlightedConfig = ZEN_WHEEL_OPTIONS.find((config) => config.option === highlightedOption);
  // Diagonal (135°) entre categoría y salir, por fuera de las opciones.
  const idleLabelOffset = Math.round(IDLE_LABEL_DISTANCE * Math.SQRT1_2);

  useEffect(() => {
    let isCancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((isReduceMotionEnabled) => {
        if (!isCancelled) setShouldReduceMotion(isReduceMotionEnabled);
      });
    return () => {
      isCancelled = true;
    };
  }, []);

  return (
    // Animated.View de reanimated no está registrado en css-interop: StyleSheet.
    <Animated.View
      testID="zen-filter-wheel"
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.overlay}>
      {/* Punto de anclaje sin tamaño en el centro del circulito: las opciones se
          colocan alrededor de él (posición calculada, va en `style`). */}
      <View
        testID="zen-filter-wheel-anchor"
        style={[styles.anchor, { right: anchorRight, bottom: anchorBottom }]}>
        {ZEN_WHEEL_OPTIONS.map((config) => (
          <WheelOption
            key={config.option}
            config={config}
            isHighlighted={highlightedOption === config.option}
            shouldReduceMotion={shouldReduceMotion}
          />
        ))}

        {highlightedConfig ? (
          // Nombre junto a la opción señalada; la `key` hace que cada cambio de
          // opción aparezca con su propio fundido. Posición calculada: va en `style`.
          <Animated.View
            key={highlightedConfig.option}
            testID="zen-filter-wheel-label-container"
            entering={FadeIn.duration(100)}
            style={[styles.labelContainer, getWheelLabelPosition(highlightedConfig)]}>
            <WheelLabel text={highlightedConfig.label} isHighlighted />
          </Animated.View>
        ) : (
          <View
            testID="zen-filter-wheel-label-container"
            style={[
              styles.labelContainer,
              {
                left: -idleLabelOffset - LABEL_WIDTH / 2,
                top: -idleLabelOffset - LABEL_HEIGHT / 2,
                alignItems: 'center',
              },
            ]}>
            <WheelLabel text={ZEN_WHEEL_IDLE_LABEL} isHighlighted={false} />
          </View>
        )}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Velo oscuro sobre todo el mapa.
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  anchor: {
    position: 'absolute',
    width: 0,
    height: 0,
  },
  option: {
    position: 'absolute',
    width: OPTION_SIZE,
    height: OPTION_SIZE,
  },
  labelContainer: {
    position: 'absolute',
    width: LABEL_WIDTH,
    height: LABEL_HEIGHT,
    justifyContent: 'center',
  },
});
