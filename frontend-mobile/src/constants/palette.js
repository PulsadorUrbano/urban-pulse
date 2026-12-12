// Paleta de colores semánticos de la app: única fuente de verdad.
// Es CommonJS para que `tailwind.config.js` pueda hacer `require` de ella. Desde aquí se
// generan las variables CSS que usan las clases de NativeWind (`bg-brand`, `text-muted`…)
// y también los valores de `Colors` (theme.ts) para las props que no admiten `className`.

/** @typedef {'background' | 'surface' | 'element' | 'selected' | 'border' | 'foreground' | 'muted' | 'brand' | 'brand-foreground' | 'danger'} PaletteToken */

/** @type {{ light: Record<PaletteToken, string>, dark: Record<PaletteToken, string> }} */
const palette = {
  light: {
    background: '#F5F7FA',
    surface: '#FFFFFF',
    element: '#EEF1F5',
    selected: '#E1E5EB',
    border: '#E3E7ED',
    foreground: '#111827',
    muted: '#6B7280',
    brand: '#0F766E',
    'brand-foreground': '#FFFFFF',
    danger: '#D92D20',
  },
  dark: {
    background: '#0B0D10',
    surface: '#17191D',
    element: '#212328',
    selected: '#2C2F35',
    border: '#2A2D33',
    foreground: '#F3F4F6',
    muted: '#A1A7B0',
    brand: '#2DD4BF',
    'brand-foreground': '#042F2B',
    // El color de error no distingue tema
    danger: '#D92D20',
  },
};

// Convierte '#RRGGBB' al formato «R G B» que espera `rgb(var(--x) / <alpha-value>)`.
/** @param {string} hexColor */
function hexToRgbChannels(hexColor) {
  const hexDigits = hexColor.replace('#', '');
  const red = parseInt(hexDigits.slice(0, 2), 16);
  const green = parseInt(hexDigits.slice(2, 4), 16);
  const blue = parseInt(hexDigits.slice(4, 6), 16);
  return `${red} ${green} ${blue}`;
}

// Genera el objeto de variables CSS (`--color-<token>`) de un esquema de color.
/** @param {Record<PaletteToken, string>} schemeColors */
function toCssVariables(schemeColors) {
  /** @type {Record<string, string>} */
  const cssVariables = {};
  for (const [token, hexColor] of Object.entries(schemeColors)) {
    cssVariables[`--color-${token}`] = hexToRgbChannels(hexColor);
  }
  return cssVariables;
}

module.exports = { palette, hexToRgbChannels, toCssVariables };
