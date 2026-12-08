const { palette, toCssVariables } = require('./src/constants/palette');

// Cada token de la paleta se expone como color semántico (`bg-surface`, `text-muted`…)
// apuntando a su variable CSS, de modo que el modo oscuro no necesita variantes `dark:`.
const semanticColors = Object.fromEntries(
  Object.keys(palette.light).map((token) => [token, `rgb(var(--color-${token}) / <alpha-value>)`]),
);

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: semanticColors,
      borderRadius: {
        card: '20px',
        control: '14px',
      },
    },
  },
  plugins: [
    // Define las variables de color en `:root` y las sobrescribe en modo oscuro.
    ({ addBase }) =>
      addBase({
        ':root': toCssVariables(palette.light),
        '@media (prefers-color-scheme: dark)': {
          ':root': toCssVariables(palette.dark),
        },
      }),
  ],
};
