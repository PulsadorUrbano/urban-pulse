import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

export interface IncidentTrackingCurrentDotProps {
  // Color del punto y del halo (color del estado actual).
  color: string;
}

const DOT_SIZE = 16;
const HALO_SIZE = 28;
const PULSE_DURATION_MS = 1000;
const HALO_MAX_SCALE = 1.4;
const HALO_START_OPACITY = 0.4;
const HALO_END_OPACITY = 0.1;
const HALO_STATIC_OPACITY = 0.3;

// Punto del paso actual del seguimiento: círculo relleno con un halo pulsante.
// Es decorativo: se oculta a los lectores de pantalla.
export function IncidentTrackingCurrentDot({ color }: IncidentTrackingCurrentDotProps) {
  const shouldReduceMotion = useReducedMotion();
  const pulseProgress = useSharedValue(0);

  useEffect(() => {
    if (shouldReduceMotion) {
      // Con movimiento reducido el halo queda estático, sin bucle.
      cancelAnimation(pulseProgress);
      pulseProgress.value = 0;
      return;
    }

    pulseProgress.value = withRepeat(
      withTiming(1, { duration: PULSE_DURATION_MS, easing: Easing.out(Easing.ease) }),
      -1,
      false,
    );

    // Se cancela el bucle al desmontar o al cambiar la preferencia.
    return () => cancelAnimation(pulseProgress);
  }, [shouldReduceMotion, pulseProgress]);

  const haloAnimatedStyle = useAnimatedStyle(() => {
    if (shouldReduceMotion) {
      return { opacity: HALO_STATIC_OPACITY, transform: [{ scale: 1 }] };
    }
    return {
      opacity: HALO_START_OPACITY + (HALO_END_OPACITY - HALO_START_OPACITY) * pulseProgress.value,
      transform: [{ scale: 1 + (HALO_MAX_SCALE - 1) * pulseProgress.value }],
    };
  });

  return (
    <View
      testID="incident-tracking-current-dot"
      style={styles.container}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {/* Animated.View no está registrado en css-interop: se usa StyleSheet. */}
      <Animated.View
        testID="incident-tracking-current-dot-halo"
        style={[styles.halo, { backgroundColor: color }, haloAnimatedStyle]}
      />
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: HALO_SIZE,
    height: HALO_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    position: 'absolute',
    width: HALO_SIZE,
    height: HALO_SIZE,
    borderRadius: HALO_SIZE / 2,
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
});
