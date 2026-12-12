import type { ZenWheelOption } from '@/types/zen-mode';

// Distancia mínima (en puntos) que hay que deslizar el dedo para señalar una
// opción de la rueda; por debajo, soltar no elige nada.
export const ZEN_WHEEL_DEAD_ZONE = 28;

// La rueda es un abanico de un cuarto de círculo que sale del circulito hacia
// arriba y a la izquierda (a la derecha está el borde de la pantalla y debajo el
// botón de mi ubicación). Ángulos en grados: 90 = arriba, 180 = izquierda.
export const ZEN_WHEEL_OPTION_ANGLES: Readonly<Record<ZenWheelOption, number>> = {
  category: 90,
  age: 120,
  clear: 150,
  exit: 180,
};

// Margen angular alrededor de cada opción. Entre opciones vecinas manda la más
// cercana; fuera del abanico (p. ej. hacia la derecha o abajo) no se señala nada.
export const ZEN_WHEEL_ANGLE_TOLERANCE = 30;

// Diferencia entre dos ángulos, entre 0 y 180 grados.
const angularDistance = (firstAngle: number, secondAngle: number) => {
  const difference = Math.abs(firstAngle - secondAngle) % 360;
  return difference > 180 ? 360 - difference : difference;
};

// Opción de la rueda hacia la que apunta el desplazamiento del dedo desde donde
// empezó el gesto (la más cercana en ángulo). En la zona muerta o fuera del
// abanico devuelve null.
export function getWheelOptionForTranslation(
  translationX: number,
  translationY: number,
  deadZone: number = ZEN_WHEEL_DEAD_ZONE,
): ZenWheelOption | null {
  if (Math.hypot(translationX, translationY) < deadZone) return null;

  // En pantalla la Y crece hacia abajo: se invierte para medir el ángulo habitual.
  const fingerAngle = (Math.atan2(-translationY, translationX) * 180) / Math.PI;

  let closestOption: ZenWheelOption | null = null;
  let closestDistance = ZEN_WHEEL_ANGLE_TOLERANCE;
  for (const [option, optionAngle] of Object.entries(ZEN_WHEEL_OPTION_ANGLES) as [
    ZenWheelOption,
    number,
  ][]) {
    const distance = angularDistance(fingerAngle, optionAngle);
    if (distance <= closestDistance) {
      closestOption = option;
      closestDistance = distance;
    }
  }
  return closestOption;
}

// Posición de una opción respecto al centro del circulito, a `radius` puntos
// (x hacia la derecha, y hacia abajo, como en pantalla).
export function getWheelOptionOffset(
  option: ZenWheelOption,
  radius: number,
): { x: number; y: number } {
  const angleInRadians = (ZEN_WHEEL_OPTION_ANGLES[option] * Math.PI) / 180;
  // `+ 0` convierte un posible -0 en 0.
  return {
    x: Math.round(Math.cos(angleInRadians) * radius) + 0,
    y: Math.round(-Math.sin(angleInRadians) * radius) + 0,
  };
}

// Elemento de la barra lateral del modo zen que queda bajo el dedo, a partir de
// su altura dentro de la barra (los elementos se reparten el alto a partes
// iguales). Fuera de la barra, o si aún no se conoce su alto, devuelve null.
export function getBarItemIndexForPosition(
  positionY: number,
  barHeight: number,
  itemCount: number,
): number | null {
  if (barHeight <= 0 || itemCount <= 0) return null;
  if (positionY < 0 || positionY >= barHeight) return null;
  return Math.floor(positionY / (barHeight / itemCount));
}
