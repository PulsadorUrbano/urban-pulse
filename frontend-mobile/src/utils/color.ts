// Opacidad (en hexadecimal) de los rellenos claritos: 0x26 ≈ 15 %.
const TINT_ALPHA_HEX = '26';

// Devuelve la versión clarita (15 % de opacidad) de un color `#RRGGBB`, para
// rellenos de fondo que dependen de un color dinámico (categoría, estado…).
export function toTintColor(hexColor: string): string {
  return `${hexColor}${TINT_ALPHA_HEX}`;
}
