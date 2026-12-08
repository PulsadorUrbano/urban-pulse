import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  type LayoutChangeEvent,
  Pressable,
  Animated as RNAnimated,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn } from 'react-native-reanimated';

import { ZEN_WHEEL_LONG_PRESS_MS } from '@/components/zen-filter-trigger';
import { HIGHLIGHTED_OPTION_SCALE } from '@/components/zen-filter-wheel';
import { useTheme } from '@/hooks/use-theme';
import { getBarItemIndexForPosition } from '@/utils/map/radial-selection';
import type { ZenFilterBarItem } from '@/utils/map/zen-filter-bar-items';

// testID del gesto de la barra (para simularlo en los tests).
export const ZEN_BAR_GESTURE_TEST_ID = 'zen-bar-gesture';
// Ancho de la barra (`w-14` = 56 dp).
export const ZEN_FILTER_BAR_WIDTH = 56;
const ITEM_CIRCLE_SIZE = 40;
// Píldora con el nombre del elemento señalado, a la izquierda de la barra.
const LABEL_WIDTH = 200;
const LABEL_HEIGHT = 32;
const LABEL_GAP = 8;

// La vibración es un extra: si el dispositivo no la admite, se ignora el fallo.
const vibrate = (feedback: () => Promise<void>) => {
  feedback().catch(() => {});
};

interface BarItemProps<TId extends string> {
  item: ZenFilterBarItem<TId>;
  isHighlighted: boolean;
  shouldReduceMotion: boolean;
  onPress: () => void;
}

// Elemento de la barra: zona táctil que ocupa su parte del alto, con un círculo
// (icono de la categoría o texto de la antigüedad). El elegido se rellena; el
// señalado durante el gesto crece.
function BarItem<TId extends string>({
  item,
  isHighlighted,
  shouldReduceMotion,
  onPress,
}: BarItemProps<TId>) {
  const theme = useTheme();
  // Se crea una sola vez (leer un ref durante el render no se permite).
  const [scale] = useState(() => new RNAnimated.Value(1));
  const usesBrandColor = item.accentColor === null;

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

  const circleFillClass = item.isSelected
    ? usesBrandColor
      ? 'bg-brand border-transparent'
      : ''
    : 'bg-element border-transparent';
  const iconColor = usesBrandColor
    ? item.isSelected
      ? theme.brandForeground
      : theme.brand
    : (item.accentColor ?? theme.brand);

  return (
    <Pressable
      testID={`zen-bar-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: item.isSelected }}
      onPress={onPress}
      className="flex-1 items-center justify-center">
      {/* RNAnimated.View no está registrado en css-interop: la escala va en `style` */}
      <RNAnimated.View style={[styles.itemCircle, { transform: [{ scale }] }]}>
        <View
          testID={`zen-bar-item-${item.id}-circle`}
          className={`flex-1 items-center justify-center rounded-full border-2 ${circleFillClass}`}
          // Relleno y borde dependen del color de la categoría: van en `style`.
          style={
            item.isSelected && !usesBrandColor
              ? { backgroundColor: item.tintColor ?? undefined, borderColor: item.accentColor ?? undefined }
              : undefined
          }>
          {item.icon ? (
            // Icono decorativo: la etiqueta ya describe el elemento. Su color es una prop
            <MaterialIcons
              name={item.icon}
              size={22}
              color={iconColor}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
          ) : (
            <Text
              numberOfLines={1}
              className={`text-xs font-semibold ${
                item.isSelected ? 'text-brand-foreground' : 'text-foreground'
              }`}>
              {item.shortLabel}
            </Text>
          )}
        </View>
      </RNAnimated.View>
    </Pressable>
  );
}

export interface ZenFilterBarProps<TId extends string> {
  items: ZenFilterBarItem<TId>[];
  onSelectItem: (itemId: TId) => void;
  // Nombre de la barra para VoiceOver (p. ej. «Filtrar por categoría»).
  accessibilityLabel: string;
}

// Barra vertical fija del modo zen (categorías o antigüedad). Se usa con un
// toque o con el mismo gesto que la rueda: mantener pulsado, deslizar en vertical
// y soltar sobre el elemento.
export function ZenFilterBar<TId extends string>({
  items,
  onSelectItem,
  accessibilityLabel,
}: ZenFilterBarProps<TId>) {
  const [barHeight, setBarHeight] = useState(0);
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);
  const [shouldReduceMotion, setShouldReduceMotion] = useState(false);
  // Los callbacks del gesto corren en JS y necesitan los valores al día.
  const highlightedIndexRef = useRef<number | null>(null);
  const barHeightRef = useRef(0);
  const itemsRef = useRef(items);
  // Tras usar el gesto, el toque que llega al soltar no debe elegir otra vez.
  const wasGestureUsedRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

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

  // Señala el elemento bajo el dedo; vibra al pasar a uno nuevo.
  const highlightItemAt = (positionY: number) => {
    const index = getBarItemIndexForPosition(positionY, barHeightRef.current, itemsRef.current.length);
    if (index === highlightedIndexRef.current) return;
    highlightedIndexRef.current = index;
    setHighlightedIndex(index);
    if (index !== null) vibrate(Haptics.selectionAsync);
  };

  const barGesture = usePanGesture({
    testID: ZEN_BAR_GESTURE_TEST_ID,
    activateAfterLongPress: ZEN_WHEEL_LONG_PRESS_MS,
    // Los callbacks actualizan estado de React: se ejecutan en el hilo de JS.
    runOnJS: true,
    onBegin: () => {
      wasGestureUsedRef.current = false;
    },
    onActivate: (event) => {
      wasGestureUsedRef.current = true;
      vibrate(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
      highlightItemAt(event.y);
    },
    onUpdate: (event) => {
      highlightItemAt(event.y);
    },
    onDeactivate: (event) => {
      const index = highlightedIndexRef.current;
      highlightedIndexRef.current = null;
      setHighlightedIndex(null);
      const item = index === null ? undefined : itemsRef.current[index];
      if (!event.canceled && item) onSelectItem(item.id);
    },
  });

  const handleLayout = (event: LayoutChangeEvent) => {
    barHeightRef.current = event.nativeEvent.layout.height;
    setBarHeight(event.nativeEvent.layout.height);
  };

  const handleItemPress = (itemId: TId) => {
    if (wasGestureUsedRef.current) {
      wasGestureUsedRef.current = false;
      return;
    }
    onSelectItem(itemId);
  };

  const highlightedItem = highlightedIndex === null ? undefined : items[highlightedIndex];
  const itemHeight = items.length > 0 ? barHeight / items.length : 0;

  return (
    // Aparece con un fundido. Animated.View de reanimated no está registrado en
    // css-interop: StyleSheet.
    <Animated.View entering={FadeIn.duration(150)} style={styles.root}>
      <GestureDetector gesture={barGesture}>
        <View
          testID="zen-filter-bar"
          accessibilityLabel={accessibilityLabel}
          onLayout={handleLayout}
          className="w-14 flex-1 rounded-full bg-surface shadow-md">
          {items.map((item, index) => (
            <BarItem
              key={item.id}
              item={item}
              isHighlighted={highlightedIndex === index}
              shouldReduceMotion={shouldReduceMotion}
              onPress={() => handleItemPress(item.id)}
            />
          ))}
        </View>
      </GestureDetector>

      {highlightedItem && highlightedIndex !== null ? (
        // Nombre del elemento señalado, a su izquierda. La `key` hace que cada
        // cambio aparezca con su fundido; la posición es calculada: va en `style`.
        <Animated.View
          key={highlightedItem.id}
          testID="zen-filter-bar-label-container"
          entering={FadeIn.duration(100)}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.labelContainer,
            { top: highlightedIndex * itemHeight + itemHeight / 2 - LABEL_HEIGHT / 2 },
          ]}>
          <View testID="zen-filter-bar-label" className="rounded-full bg-brand px-3 py-1.5 shadow-md">
            <Text numberOfLines={1} className="text-sm font-semibold text-brand-foreground">
              {highlightedItem.label}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  itemCircle: {
    width: ITEM_CIRCLE_SIZE,
    height: ITEM_CIRCLE_SIZE,
  },
  labelContainer: {
    position: 'absolute',
    right: ZEN_FILTER_BAR_WIDTH + LABEL_GAP,
    width: LABEL_WIDTH,
    height: LABEL_HEIGHT,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
