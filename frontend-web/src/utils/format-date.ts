export function formatDateTime(isoDate: string): string {
  const date = new Date(isoDate);
  return Number.isNaN(date.getTime())
    ? isoDate
    : date.toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
}
