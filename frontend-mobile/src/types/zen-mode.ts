// Opciones de la rueda del modo zen del mapa (↑ categoría, ← antigüedad,
// ↓ limpiar filtros, → salir del modo zen).
export type ZenWheelOption = 'category' | 'age' | 'clear' | 'exit';

// Barra lateral visible en modo zen: la del filtro elegido en la rueda o ninguna.
export type ZenFilterBarKind = 'category' | 'age' | null;

// Estado de la rueda mientras se mantiene pulsado el circulito.
export interface ZenWheelState {
  isOpen: boolean;
  // Opción hacia la que apunta el dedo; null en la zona muerta.
  highlightedOption: ZenWheelOption | null;
}

export const CLOSED_ZEN_WHEEL_STATE: ZenWheelState = { isOpen: false, highlightedOption: null };
