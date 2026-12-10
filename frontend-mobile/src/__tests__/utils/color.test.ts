/// <reference types="jest" />
import { toTintColor } from '@/utils/color';

describe('toTintColor', () => {
  it('añade una opacidad del 15 % (0x26) al color hexadecimal', () => {
    expect(toTintColor('#0F766E')).toBe('#0F766E26');
  });
});
