/// <reference types="jest" />
import { formatRelativeIncidentDate, formatShortDate } from '@/utils/relative-date';

// «Ahora» fijo: 6 de diciembre de 2026 a mediodía (hora local).
const NOW = new Date(2026, 11, 6, 12, 0, 0);

// Fecha ISO de hace `days` días naturales respecto a NOW.
function daysAgo(days: number): string {
  return new Date(2026, 11, 6 - days, 9, 30, 0).toISOString();
}

describe('formatRelativeIncidentDate', () => {
  it.each([
    [0, 'hoy'],
    [1, 'ayer'],
    [2, 'hace 2 días'],
    [6, 'hace 6 días'],
    [7, 'hace 1 semana'],
    [13, 'hace 1 semana'],
    [14, 'hace 2 semanas'],
    [29, 'hace 4 semanas'],
  ])('hace %i días → «%s»', (days, expected) => {
    expect(formatRelativeIncidentDate(daysAgo(days), NOW)).toBe(expected);
  });

  it('a partir de 30 días muestra la fecha completa DD/MM/AAAA', () => {
    expect(formatRelativeIncidentDate(daysAgo(30), NOW)).toBe('06/11/2026');
    expect(formatRelativeIncidentDate(daysAgo(400), NOW)).toBe(formatShortDate(new Date(daysAgo(400))));
  });

  it('una fecha futura se muestra como «hoy»', () => {
    expect(formatRelativeIncidentDate(new Date(2026, 11, 8).toISOString(), NOW)).toBe('hoy');
  });

  it('devuelve null con una fecha no válida', () => {
    expect(formatRelativeIncidentDate('no-es-una-fecha', NOW)).toBeNull();
  });
});
