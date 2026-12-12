/// <reference types="jest" />
import {
  INCIDENT_TRACKING_STEPS,
  buildIncidentTrackingSteps,
  getIncidentTrackingProgress,
} from '@/utils/incident-tracking';
import type { IncidentStatus } from '@/types/incident';
import type { IncidentTrackingStepState } from '@/types/incident-tracking';

const MAIN_PATH_STATUSES: IncidentStatus[] = [
  'reported',
  'validated',
  'assigned',
  'in_progress',
  'resolved',
  'closed',
];

const ALL_STATUSES: IncidentStatus[] = [...MAIN_PATH_STATUSES, 'rejected', 'reopened'];

// Devuelve solo los estados visuales de cada paso, en orden, para comparar de forma legible.
function getStepStates(status: IncidentStatus): IncidentTrackingStepState[] {
  return buildIncidentTrackingSteps(status).map((step) => step.state);
}

describe('INCIDENT_TRACKING_STEPS', () => {
  it('define el camino principal en el orden esperado', () => {
    expect(INCIDENT_TRACKING_STEPS).toEqual(MAIN_PATH_STATUSES);
  });
});

describe('buildIncidentTrackingSteps', () => {
  describe('camino principal', () => {
    it.each([
      ['reported', 0],
      ['validated', 1],
      ['assigned', 2],
      ['in_progress', 3],
      ['resolved', 4],
    ] as const)('con %s: anteriores done, actual current y posteriores pending', (status, currentIndex) => {
      const steps = buildIncidentTrackingSteps(status);

      expect(steps).toHaveLength(6);
      expect(steps.map((step) => step.status)).toEqual(MAIN_PATH_STATUSES);
      steps.forEach((step, index) => {
        const expectedState = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'pending';
        expect(step.state).toBe(expectedState);
      });
    });

    it('con closed: los 5 primeros pasos están done, el último es current y ninguno pending', () => {
      const steps = buildIncidentTrackingSteps('closed');

      expect(steps).toHaveLength(6);
      expect(steps.map((step) => step.state)).toEqual([
        'done',
        'done',
        'done',
        'done',
        'done',
        'current',
      ]);
      expect(steps.some((step) => step.state === 'pending')).toBe(false);
    });

    it('no marca ningún paso como current en el camino principal distinto del estado actual', () => {
      MAIN_PATH_STATUSES.forEach((status) => {
        const currentSteps = buildIncidentTrackingSteps(status).filter((step) => step.state === 'current');
        expect(currentSteps.map((step) => step.status)).toEqual([status]);
      });
    });
  });

  describe('rejected', () => {
    it('devuelve solo Reportada (done) y Rechazada (rejected)', () => {
      expect(buildIncidentTrackingSteps('rejected')).toEqual([
        { status: 'reported', state: 'done' },
        { status: 'rejected', state: 'rejected' },
      ]);
    });
  });

  describe('reopened', () => {
    it('devuelve 6 pasos del camino principal', () => {
      const steps = buildIncidentTrackingSteps('reopened');

      expect(steps).toHaveLength(6);
      expect(steps.map((step) => step.status)).toEqual(MAIN_PATH_STATUSES);
    });

    it('marca Reportada y Validada como done, y de Asignada a Cerrada como pending', () => {
      expect(getStepStates('reopened')).toEqual([
        'done',
        'done',
        'pending',
        'pending',
        'pending',
        'pending',
      ]);
    });

    it('no deja ningún paso como current', () => {
      expect(getStepStates('reopened')).not.toContain('current');
    });
  });

  it('no incluye el estado rejected en el camino de ningún estado que no sea rejected', () => {
    ALL_STATUSES.filter((status) => status !== 'rejected').forEach((status) => {
      expect(buildIncidentTrackingSteps(status).some((step) => step.status === 'rejected')).toBe(false);
    });
  });

  it('cada llamada devuelve un array nuevo, sin compartir referencias entre llamadas', () => {
    ALL_STATUSES.forEach((status) => {
      const firstCall = buildIncidentTrackingSteps(status);
      const secondCall = buildIncidentTrackingSteps(status);

      expect(firstCall).toEqual(secondCall);
      expect(firstCall).not.toBe(secondCall);
      firstCall.forEach((step, index) => {
        expect(step).not.toBe(secondCall[index]);
      });
    });
  });

  it('mutar el resultado de una llamada no afecta a la siguiente', () => {
    const steps = buildIncidentTrackingSteps('assigned');
    steps[0].state = 'pending';
    steps.pop();

    const freshSteps = buildIncidentTrackingSteps('assigned');
    expect(freshSteps).toHaveLength(6);
    expect(freshSteps[0].state).toBe('done');
  });
});

describe('getIncidentTrackingProgress', () => {
  it.each([
    ['reported', 1],
    ['validated', 2],
    ['assigned', 3],
    ['in_progress', 4],
    ['resolved', 5],
    ['closed', 6],
  ] as const)('con %s devuelve paso %i de 6', (status, currentStepNumber) => {
    expect(getIncidentTrackingProgress(status)).toEqual({ currentStepNumber, totalSteps: 6 });
  });

  it('con rejected devuelve {2, 2}', () => {
    expect(getIncidentTrackingProgress('rejected')).toEqual({ currentStepNumber: 2, totalSteps: 2 });
  });

  it('con reopened devuelve {3, 6}', () => {
    expect(getIncidentTrackingProgress('reopened')).toEqual({ currentStepNumber: 3, totalSteps: 6 });
  });

  it('devuelve números enteros mayores o iguales a 1', () => {
    ALL_STATUSES.forEach((status) => {
      const { currentStepNumber, totalSteps } = getIncidentTrackingProgress(status);
      expect(Number.isInteger(currentStepNumber)).toBe(true);
      expect(Number.isInteger(totalSteps)).toBe(true);
      expect(currentStepNumber).toBeGreaterThanOrEqual(1);
      expect(totalSteps).toBeGreaterThanOrEqual(1);
    });
  });

  it('currentStepNumber nunca supera a totalSteps', () => {
    ALL_STATUSES.forEach((status) => {
      const { currentStepNumber, totalSteps } = getIncidentTrackingProgress(status);
      expect(currentStepNumber).toBeLessThanOrEqual(totalSteps);
    });
  });

  it('devuelve un objeto nuevo en cada llamada', () => {
    const firstCall = getIncidentTrackingProgress('closed');
    const secondCall = getIncidentTrackingProgress('closed');

    expect(firstCall).toEqual(secondCall);
    expect(firstCall).not.toBe(secondCall);
  });
});
