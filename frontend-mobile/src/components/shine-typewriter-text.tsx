import MaskedView from '@react-native-masked-view/masked-view';
import { useCallback, useEffect, useState, type ComponentType, type ReactElement } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type ViewProps } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { ThemedText } from '@/components/themed-text';
import { TypewriterText, type TypewriterTextProps } from '@/components/typewriter-text';

// Los tipos de clase que publica la librería no encajan con los de React 19, así que
// se reexpone con sus props reales como componente tipado (sin `any`).
const TextMask = MaskedView as unknown as ComponentType<ViewProps & { maskElement: ReactElement }>;

export type ShineTypewriterTextProps = Omit<TypewriterTextProps, 'onTypingComplete'>;

// Duración de cada pasada del brillo y pausa entre pasadas: lento y sutil.
export const SHINE_SWEEP_DURATION_MS = 1600;
export const SHINE_PAUSE_MS = 3500;
// Ancho total de la franja de brillo y su inclinación diagonal.
const SHINE_BAND_WIDTH = 48;
const SHINE_ROTATION = '20deg';

// Texto con efecto typewriter que, al terminar de escribirse, recibe un brillo
// diagonal que lo recorre cada pocos segundos. El brillo se recorta a las letras
// con `MaskedView`; con «reducir movimiento» activado no se anima.
export function ShineTypewriterText({ text, speedMs, ...textProps }: ShineTypewriterTextProps) {
  const shouldReduceMotion = useReducedMotion();
  const [isTypingComplete, setIsTypingComplete] = useState(false);
  const [textWidth, setTextWidth] = useState(0);
  const shineProgress = useSharedValue(0);

  const handleTypingComplete = useCallback(() => setIsTypingComplete(true), []);

  const handleLayout = (event: LayoutChangeEvent) => {
    setTextWidth(event.nativeEvent.layout.width);
  };

  const isShineVisible = isTypingComplete && textWidth > 0 && !shouldReduceMotion;

  useEffect(() => {
    if (!isShineVisible) return;

    const sweep = withTiming(1, {
      duration: SHINE_SWEEP_DURATION_MS,
      easing: Easing.inOut(Easing.ease),
    });
    // Primera pasada nada más escribirse; después, una pasada tras cada pausa.
    shineProgress.value = 0;
    shineProgress.value = withSequence(
      sweep,
      withRepeat(
        withSequence(withTiming(0, { duration: 0 }), withDelay(SHINE_PAUSE_MS, sweep)),
        -1,
        false,
      ),
    );

    // Se cancela el bucle al desmontar o al dejar de mostrarse.
    return () => cancelAnimation(shineProgress);
  }, [isShineVisible, shineProgress]);

  // La franja entra por la izquierda (fuera del texto) y sale por la derecha.
  const shineAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          -SHINE_BAND_WIDTH * 2 + (textWidth + SHINE_BAND_WIDTH * 4) * shineProgress.value,
      },
      { rotate: SHINE_ROTATION },
    ],
  }));

  return (
    <View testID="shine-container" onLayout={handleLayout}>
      <TypewriterText
        {...textProps}
        text={text}
        speedMs={speedMs}
        onTypingComplete={handleTypingComplete}
      />
      {isShineVisible ? (
        // Capa decorativa: se oculta a los lectores de pantalla y no captura toques
        <TextMask
          testID="shine-overlay"
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill}
          // La máscara es el mismo texto ya completo: el brillo solo se ve dentro de las letras
          maskElement={
            <ThemedText {...textProps}>{text}</ThemedText>
          }>
          {/* Animated.View no está registrado en css-interop: se usa StyleSheet. */}
          <Animated.View style={[styles.band, shineAnimatedStyle]}>
            <View style={[styles.bandEdge, styles.bandSoft]} />
            <View style={[styles.bandCore, styles.bandBright]} />
            <View style={[styles.bandEdge, styles.bandSoft]} />
          </Animated.View>
        </TextMask>
      ) : null}
    </View>
  );
}

// Franja en tres tiras (bordes suaves y centro más intenso) para simular un
// degradado sin añadir dependencias.
const styles = StyleSheet.create({
  band: {
    position: 'absolute',
    top: '-50%',
    bottom: '-50%',
    width: SHINE_BAND_WIDTH,
    flexDirection: 'row',
  },
  bandEdge: {
    flex: 1,
  },
  bandCore: {
    flex: 1,
  },
  bandSoft: {
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  bandBright: {
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
});
