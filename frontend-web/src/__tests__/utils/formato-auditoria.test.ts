import { expect, it } from 'vitest';
import { describirValor, sinCambio } from '../../utils/formato-auditoria';

it('diferencia ausencia, null, array vacío y valores traducidos', () => {
  expect(describirValor(undefined)).toBe('No incluido');
  expect(describirValor(null)).toBe('Sin valor');
  expect(describirValor([])).toBe('Lista vacía');
  expect(describirValor('high')).toBe('Alta');
  expect(describirValor('reported')).toBe('Pendiente de validar');
  expect(describirValor('<script>texto</script>')).toBe('<script>texto</script>');
});
it('compara listas por contenido sin depender de su orden', () => {
  expect(sinCambio({ before: ['b', 'a'], after: ['a', 'b'] })).toBe(true);
  expect(sinCambio({ before: null, after: [] })).toBe(false);
  expect(sinCambio({ before: 'high', after: 'high' })).toBe(true);
});
