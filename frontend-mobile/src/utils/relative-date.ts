// Días a partir de los cuales se muestra la fecha completa en vez de la relativa.
const RELATIVE_DATE_MAX_DAYS = 30;
const DAYS_PER_WEEK = 7;
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

// Formatea una fecha como DD/MM/AAAA.
export function formatShortDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

// Inicio del día (00:00 local) de una fecha, para contar días naturales.
function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

// Fecha relativa de una incidencia: «hoy», «ayer», «hace N días», «hace N
// semanas» durante el primer mes; después, la fecha completa (DD/MM/AAAA).
// Devuelve null si la fecha no es válida.
export function formatRelativeIncidentDate(isoDate: string, now: Date = new Date()): string | null {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return null;

  const elapsedDays = Math.round((startOfDay(now) - startOfDay(date)) / MILLISECONDS_PER_DAY);

  // Una fecha futura (reloj desajustado) se trata como «hoy».
  if (elapsedDays <= 0) return 'hoy';
  if (elapsedDays === 1) return 'ayer';
  if (elapsedDays < DAYS_PER_WEEK) return `hace ${elapsedDays} días`;
  if (elapsedDays < RELATIVE_DATE_MAX_DAYS) {
    const elapsedWeeks = Math.floor(elapsedDays / DAYS_PER_WEEK);
    return elapsedWeeks === 1 ? 'hace 1 semana' : `hace ${elapsedWeeks} semanas`;
  }
  return formatShortDate(date);
}
