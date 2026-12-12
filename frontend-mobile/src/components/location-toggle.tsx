import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

export interface LocationToggleProps {
  isLocationEnabled: boolean;
  onToggle: () => void;
  disabled?: boolean;
}

// Diámetro del botón (clases `h-14 w-14` = 56dp); la pantalla lo usa para
// reservar el espacio del footer. Si cambia, hay que cambiar también las clases.
export const LOCATION_TOGGLE_SIZE = 56;

const TOGGLE_ICON_SIZE = 24;
export const LOCATION_TOGGLE_TRANSITION_MS = 200;

// Botón circular para activar o desactivar el envío de la ubicación. Con la
// ubicación apagada, una línea diagonal tacha el icono. Al cambiar de estado, el
// fondo de marca aparece o se desvanece y la línea se dibuja o se recoge.
export function LocationToggle({ isLocationEnabled, onToggle, disabled = false }: LocationToggleProps) {
  const theme = useTheme();
  // 1 = activada, 0 = apagada. Se crea una sola vez (leer un ref durante el render no se permite).
  const [enabledProgress] = useState(() => new Animated.Value(isLocationEnabled ? 1 : 0));
  const isFirstRenderRef = useRef(true);

  useEffect(() => {
    // En el primer render el valor inicial ya es el correcto: no se anima.
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }

    const targetValue = isLocationEnabled ? 1 : 0;
    let isCancelled = false;
    // Con «reducir movimiento» activado, el cambio es inmediato.
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((shouldReduceMotion) => {
        if (isCancelled) return;
        if (shouldReduceMotion) {
          enabledProgress.setValue(targetValue);
          return;
        }
        Animated.timing(enabledProgress, {
          toValue: targetValue,
          duration: LOCATION_TOGGLE_TRANSITION_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      });

    return () => {
      isCancelled = true;
    };
  }, [isLocationEnabled, enabledProgress]);

  // La línea mide 0 con la ubicación activada y su largo completo apagada.
  const strikeScale = enabledProgress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={isLocationEnabled ? 'Desactivar ubicación' : 'Activar ubicación'}
      accessibilityState={{ checked: isLocationEnabled, disabled }}
      disabled={disabled}
      onPress={onToggle}
      className={`h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-element active:opacity-70${
        disabled ? ' opacity-70' : ''
      }`}>
      {/* Capa base (apagada): fondo neutro e icono en el color del texto */}
      <MaterialIcons name="location-on" size={TOGGLE_ICON_SIZE} color={theme.text} />

      {/* Capa activada: fondo de marca (como el botón Enviar) que aparece con un fundido.
          Animated.View no está registrado en css-interop: se posiciona con StyleSheet. */}
      <Animated.View
        testID="location-toggle-enabled-layer"
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { opacity: enabledProgress }]}>
        <View className="flex-1 items-center justify-center bg-brand">
          <MaterialIcons
            name="location-on"
            size={TOGGLE_ICON_SIZE}
            color={theme.brandForeground}
          />
        </View>
      </Animated.View>

      <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
        {/* Línea diagonal (w-12 = 48dp, h-[2px]) que tacha el icono; crece desde el centro */}
        <Animated.View
          testID="location-toggle-strike"
          style={{ transform: [{ rotate: '-45deg' }, { scaleX: strikeScale }] }}>
          <View className="h-[2px] w-12 rounded-full bg-foreground" />
        </Animated.View>
      </View>
    </Pressable>
  );
}
