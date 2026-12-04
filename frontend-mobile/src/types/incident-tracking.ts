import type { IncidentStatus } from './incident';

// Estado visual de un paso de la línea de tiempo de seguimiento
export type IncidentTrackingStepState = 'done' | 'current' | 'pending' | 'rejected';

// Paso de la línea de tiempo: el estado de la incidencia al que corresponde
// y cómo debe pintarse según el estado actual de la incidencia.
export interface IncidentTrackingStep {
  status: IncidentStatus;
  state: IncidentTrackingStepState;
}

// Progreso para mostrar "Paso X de Y" y la mini barra
export interface IncidentTrackingProgress {
  currentStepNumber: number;
  totalSteps: number;
}
