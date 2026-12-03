import type { IncidentStatus } from '@/types/incident';
import type {
  IncidentTrackingProgress,
  IncidentTrackingStep,
} from '@/types/incident-tracking';

// Camino principal de una incidencia, en orden. `rejected` y `reopened`
// son ramas especiales que se derivan aparte.
export const INCIDENT_TRACKING_STEPS: readonly IncidentStatus[] = [
  'reported',
  'validated',
  'assigned',
  'in_progress',
  'resolved',
  'closed',
];

const TOTAL_MAIN_STEPS = INCIDENT_TRACKING_STEPS.length;

// Construye los pasos a mostrar en la línea de tiempo para un estado dado.
export function buildIncidentTrackingSteps(status: IncidentStatus): IncidentTrackingStep[] {
  // Rama rechazada: solo se muestra "reportada" y el rechazo
  if (status === 'rejected') {
    return [
      { status: 'reported', state: 'done' },
      { status: 'rejected', state: 'rejected' },
    ];
  }

  // Reabierta: vuelve a la fase de asignación; reportada y validada ya pasaron
  if (status === 'reopened') {
    return INCIDENT_TRACKING_STEPS.map((stepStatus, index) => ({
      status: stepStatus,
      state: index < 2 ? 'done' : 'pending',
    }));
  }

  const currentIndex = INCIDENT_TRACKING_STEPS.indexOf(status);
  return INCIDENT_TRACKING_STEPS.map((stepStatus, index) => ({
    status: stepStatus,
    state: index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'pending',
  }));
}

// Devuelve el número de paso actual (base 1) y el total de pasos visibles.
export function getIncidentTrackingProgress(status: IncidentStatus): IncidentTrackingProgress {
  if (status === 'rejected') {
    return { currentStepNumber: 2, totalSteps: 2 };
  }
  if (status === 'reopened') {
    return { currentStepNumber: 3, totalSteps: TOTAL_MAIN_STEPS };
  }
  return {
    currentStepNumber: INCIDENT_TRACKING_STEPS.indexOf(status) + 1,
    totalSteps: TOTAL_MAIN_STEPS,
  };
}
