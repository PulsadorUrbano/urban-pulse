/// <reference types="jest" />
import {
  getBarItemIndexForPosition,
  getWheelOptionForTranslation,
  getWheelOptionOffset,
  ZEN_WHEEL_DEAD_ZONE,
} from '@/utils/map/radial-selection';

// Desplazamiento de `distance` puntos con el ángulo dado (90 = arriba, 180 = izquierda).
const translationAt = (angleInDegrees: number, distance = 80): [number, number] => {
  const angleInRadians = (angleInDegrees * Math.PI) / 180;
  return [Math.cos(angleInRadians) * distance, -Math.sin(angleInRadians) * distance];
};

describe('getWheelOptionForTranslation', () => {
  it.each([
    [90, 'category'],
    [120, 'age'],
    [150, 'clear'],
    [180, 'exit'],
  ])('hacia %p° señala %p', (angle, expectedOption) => {
    expect(getWheelOptionForTranslation(...translationAt(angle))).toBe(expectedOption);
  });

  it('entre dos opciones manda la más cercana', () => {
    expect(getWheelOptionForTranslation(...translationAt(100))).toBe('category');
    expect(getWheelOptionForTranslation(...translationAt(110))).toBe('age');
    expect(getWheelOptionForTranslation(...translationAt(170))).toBe('exit');
  });

  it('un poco por fuera de los extremos del abanico aún señala la opción del extremo', () => {
    expect(getWheelOptionForTranslation(...translationAt(65))).toBe('category');
    expect(getWheelOptionForTranslation(...translationAt(205))).toBe('exit');
  });

  it('hacia la derecha o hacia abajo no señala nada (no hay opciones ahí)', () => {
    expect(getWheelOptionForTranslation(80, 0)).toBeNull();
    expect(getWheelOptionForTranslation(0, 80)).toBeNull();
    expect(getWheelOptionForTranslation(...translationAt(45))).toBeNull();
    expect(getWheelOptionForTranslation(...translationAt(240))).toBeNull();
  });

  it('dentro de la zona muerta no señala nada', () => {
    expect(getWheelOptionForTranslation(0, 0)).toBeNull();
    expect(getWheelOptionForTranslation(-10, -15)).toBeNull();
    expect(getWheelOptionForTranslation(0, -(ZEN_WHEEL_DEAD_ZONE - 1))).toBeNull();
  });

  it('justo en el borde de la zona muerta ya señala la opción', () => {
    expect(getWheelOptionForTranslation(0, -ZEN_WHEEL_DEAD_ZONE)).toBe('category');
  });
});

describe('getWheelOptionOffset', () => {
  it('categoría va justo encima y salir justo a la izquierda del circulito', () => {
    expect(getWheelOptionOffset('category', 100)).toEqual({ x: 0, y: -100 });
    expect(getWheelOptionOffset('exit', 100)).toEqual({ x: -100, y: 0 });
  });

  it('antigüedad y limpiar quedan arriba a la izquierda, entre ambas', () => {
    expect(getWheelOptionOffset('age', 100)).toEqual({ x: -50, y: -87 });
    expect(getWheelOptionOffset('clear', 100)).toEqual({ x: -87, y: -50 });
  });
});

describe('getBarItemIndexForPosition', () => {
  it('reparte el alto de la barra a partes iguales entre los elementos', () => {
    expect(getBarItemIndexForPosition(0, 400, 4)).toBe(0);
    expect(getBarItemIndexForPosition(99, 400, 4)).toBe(0);
    expect(getBarItemIndexForPosition(100, 400, 4)).toBe(1);
    expect(getBarItemIndexForPosition(399, 400, 4)).toBe(3);
  });

  it('fuera de la barra no señala nada', () => {
    expect(getBarItemIndexForPosition(-1, 400, 4)).toBeNull();
    expect(getBarItemIndexForPosition(400, 400, 4)).toBeNull();
  });

  it('sin alto medido o sin elementos no señala nada', () => {
    expect(getBarItemIndexForPosition(10, 0, 4)).toBeNull();
    expect(getBarItemIndexForPosition(10, 400, 0)).toBeNull();
  });
});
