import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  type AccessibilityActionEvent,
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { useTheme } from '@/hooks/use-theme';
import { CLOSED_ZEN_WHEEL_STATE, type ZenWheelOption, type ZenWheelState } from '@/types/zen-mode';
import { getWheelOptionForTranslation } from '@/utils/map/radial-selection';

export interface ZenFilterTriggerProps {
  onSelectOption: (option: ZenWheelOption) => void;
  // Avisa de que la rueda se abre, cambia de opción señalada o se cierra.
  onWheelStateChange: (wheelState: ZenWheelState) => void;
}

// Diámetro del circulito (clases `h-12 w-12` = 48dp), el mismo que el botón de mi ubicación.
export const ZEN_FILTER_TRIGGER_SIZE = 48;

// Tiempo que hay que mantener pulsado el circulito para que se abra la rueda.
export const ZEN_WHEEL_LONG_PRESS_MS = 300;

// testID del gesto de la rueda (para simularlo en los tests).
export const ZEN_WHEEL_GESTURE_TEST_ID = 'zen-wheel-gesture';

// Acciones de VoiceOver/TalkBack: la alternativa accesible al gesto de la rueda.
export const ZEN_WHEEL_ACCESSIBILITY_ACTIONS: readonly { name: ZenWheelOption; label: string }[] = [
  { name: 'category', label: 'Filtrar por categoría' },
  { name: 'age', label: 'Filtrar por antigüedad' },
  { name: 'clear', label: 'Limpiar filtros' },
  { name: 'exit', label: 'Salir del modo zen' },
];

// Pista que aparece al tocar el circulito sin mantenerlo pulsado.
export const ZEN_TRIGGER_HINT_TEXT = 'Mantén pulsado para filtrar';
export const ZEN_TRIGGER_HINT_DURATION_MS = 2000;

const isZenWheelOption = (actionName: string): actionName is ZenWheelOption =>
  ZEN_WHEEL_ACCESSIBILITY_ACTIONS.some((action) => action.name === actionName);

// La vibración es un extra: si el dispositivo no la admite, se ignora el fallo.
const vibrate = (feedback: () => Promise<void>) => {
  feedback().catch(() => {});
};

// Circulito flotante del modo zen: el único control del mapa en este modo.
// Mantenerlo pulsado abre la rueda; deslizando se señala una opción y al soltar
// se elige. Un toque normal enseña una pista.
export function ZenFilterTrigger({ onSelectOption, onWheelStateChange }: ZenFilterTriggerProps) {
  const theme = useTheme();
  const [isHintVisible, setIsHintVisible] = useState(false);
  const hintTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Opción señalada durante el gesto (los callbacks del gesto corren en JS).
  const highlightedOptionRef = useRef<ZenWheelOption | null>(null);
  // Tras usar la rueda, el toque que llega al soltar no debe mostrar la pista.
  const wasWheelUsedRef = useRef(false);

  // Al desmontar se cancela el temporizador de la pista.
  useEffect(
    () => () => {
      if (hintTimeoutRef.current) clearTimeout(hintTimeoutRef.current);
    },
    [],
  );

  const wheelGesture = usePanGesture({
    testID: ZEN_WHEEL_GESTURE_TEST_ID,
    activateAfterLongPress: ZEN_WHEEL_LONG_PRESS_MS,
    // Los callbacks actualizan estado de React: se ejecutan en el hilo de JS.
    runOnJS: true,
    onBegin: () => {
      wasWheelUsedRef.current = false;
    },
    onActivate: () => {
      wasWheelUsedRef.current = true;
      highlightedOptionRef.current = null;
      onWheelStateChange({ isOpen: true, highlightedOption: null });
      vibrate(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    },
    onUpdate: (event) => {
      const option = getWheelOptionForTranslation(event.translationX, event.translationY);
      if (option === highlightedOptionRef.current) return;
      highlightedOptionRef.current = option;
      onWheelStateChange({ isOpen: true, highlightedOption: option });
      // Vibra al pasar a una opción, no al volver a la zona muerta.
      if (option !== null) vibrate(Haptics.selectionAsync);
    },
    onDeactivate: (event) => {
      const option = highlightedOptionRef.current;
      highlightedOptionRef.current = null;
      onWheelStateChange(CLOSED_ZEN_WHEEL_STATE);
      if (!event.canceled && option !== null) onSelectOption(option);
    },
  });

  // Un toque normal no filtra: enseña cómo se usa durante unos segundos.
  const showHint = () => {
    if (wasWheelUsedRef.current) {
      wasWheelUsedRef.current = false;
      return;
    }
    if (hintTimeoutRef.current) clearTimeout(hintTimeoutRef.current);
    setIsHintVisible(true);
    AccessibilityInfo.announceForAccessibility(ZEN_TRIGGER_HINT_TEXT);
    hintTimeoutRef.current = setTimeout(() => {
      setIsHintVisible(false);
      hintTimeoutRef.current = null;
    }, ZEN_TRIGGER_HINT_DURATION_MS);
  };

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    const actionName = event.nativeEvent.actionName;
    if (isZenWheelOption(actionName)) onSelectOption(actionName);
  };

  return (
    <View>
      <GestureDetector gesture={wheelGesture}>
        <Pressable
          testID="zen-filter-trigger"
          accessibilityRole="button"
          accessibilityLabel="Filtros del mapa"
          accessibilityHint="Mantén pulsado y desliza para elegir un filtro"
          accessibilityActions={ZEN_WHEEL_ACCESSIBILITY_ACTIONS.map((action) => ({ ...action }))}
          onAccessibilityAction={handleAccessibilityAction}
          onPress={showHint}
          className="h-12 w-12 items-center justify-center rounded-full bg-brand shadow-md active:opacity-80">
          {/* Icono decorativo: la etiqueta ya describe el control. Su color es una prop */}
          <MaterialIcons
            name="tune"
            size={22}
            color={theme.brandForeground}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </Pressable>
      </GestureDetector>

      {isHintVisible ? (
        // Globo a la izquierda del circulito; no captura toques. Animated.View de
        // reanimated no está registrado en css-interop: se posiciona con StyleSheet.
        <Animated.View
          testID="zen-filter-trigger-hint"
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(150)}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={styles.hintContainer}>
          <View className="rounded-full bg-foreground px-3 py-2 shadow-md">
            <Text numberOfLines={1} className="text-xs font-semibold text-background">
              {ZEN_TRIGGER_HINT_TEXT}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // A la izquierda del circulito (48 dp + 8 dp de separación) y centrado en vertical;
  // el ancho fijo evita que el texto se parta en el hueco estrecho de la columna.
  hintContainer: {
    position: 'absolute',
    right: ZEN_FILTER_TRIGGER_SIZE + 8,
    top: 0,
    bottom: 0,
    width: 220,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
