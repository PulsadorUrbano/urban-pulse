import type { ParCambio, ValorCambio } from '../types/auditoria';

const ETIQUETAS: Record<string, string> = {
  low: 'Baja', medium: 'Media', high: 'Alta', reported: 'Pendiente de validar', validated: 'Validada',
  rejected: 'Descartada', assigned: 'Asignada', in_progress: 'En progreso', resolved: 'Resuelta',
  reopened: 'Reabierta', closed: 'Cerrada',
};
export function describirValor(valor: ValorCambio | undefined): string {
  if (valor === undefined) return 'No incluido';
  if (valor === null) return 'Sin valor';
  if (Array.isArray(valor)) return valor.length ? valor.join(', ') : 'Lista vacía';
  return ETIQUETAS[valor] ?? valor;
}
export function sinCambio(par: ParCambio): boolean {
  if (Array.isArray(par.before) && Array.isArray(par.after)) {
    return JSON.stringify([...par.before].sort()) === JSON.stringify([...par.after].sort());
  }
  return par.before === par.after;
}
