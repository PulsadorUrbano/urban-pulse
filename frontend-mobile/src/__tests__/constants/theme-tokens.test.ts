/// <reference types="jest" />
import { Colors } from '@/constants/theme';
import { hexToRgbChannels, palette, toCssVariables } from '@/constants/palette';

// Configuración real de Tailwind: se carga para comprobar que sale de la misma paleta.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tailwindConfig = require('../../../tailwind.config.js') as {
  theme: { extend: { colors: Record<string, string> } };
  plugins: ((helpers: { addBase: (styles: Record<string, unknown>) => void }) => void)[];
};

describe('tokens del tema', () => {
  it('cada token de la paleta es un color de Tailwind apuntando a su variable CSS', () => {
    for (const token of Object.keys(palette.light)) {
      expect(tailwindConfig.theme.extend.colors[token]).toBe(
        `rgb(var(--color-${token}) / <alpha-value>)`,
      );
    }
  });

  it('los modos claro y oscuro tienen los mismos tokens', () => {
    expect(Object.keys(palette.dark).sort()).toEqual(Object.keys(palette.light).sort());
  });

  it('las variables CSS de :root y del modo oscuro salen de la paleta', () => {
    let baseStyles: Record<string, unknown> = {};
    tailwindConfig.plugins[0]({
      addBase: (styles) => {
        baseStyles = styles;
      },
    });

    expect(baseStyles[':root']).toEqual(toCssVariables(palette.light));
    expect(baseStyles['@media (prefers-color-scheme: dark)']).toEqual({
      ':root': toCssVariables(palette.dark),
    });
  });

  it('convierte un color hexadecimal a canales RGB', () => {
    expect(hexToRgbChannels('#0F766E')).toBe('15 118 110');
  });

  it('Colors (para props sin className) usa los mismos valores que la paleta', () => {
    for (const scheme of ['light', 'dark'] as const) {
      expect(Colors[scheme].text).toBe(palette[scheme].foreground);
      expect(Colors[scheme].textSecondary).toBe(palette[scheme].muted);
      expect(Colors[scheme].background).toBe(palette[scheme].background);
      expect(Colors[scheme].surface).toBe(palette[scheme].surface);
      expect(Colors[scheme].brand).toBe(palette[scheme].brand);
      expect(Colors[scheme].brandForeground).toBe(palette[scheme]['brand-foreground']);
      expect(Colors[scheme].error).toBe(palette[scheme].danger);
    }
  });
});
