/// <reference types="jest" />
import { render, screen, within } from '@testing-library/react-native';
import React from 'react';

import { STATUS_LABELS } from '@/components/incident-status-badge';
import {
  IncidentTrackingTimeline,
  PENDING_RING_CLASS,
  PENDING_SEGMENT_CLASS,
} from '@/components/incident-tracking-timeline';
import { INCIDENT_TRACKING_MESSAGES } from '@/constants/incident-tracking-messages';
import { IncidentStatusColors } from '@/constants/theme';
import { type IncidentStatus } from '@/types/incident';

// El punto animado usa react-native-reanimated, cuyo módulo nativo no existe en Jest.
// Se sustituye por un View simple que expone el color recibido y un testID observable.
jest.mock('@/components/incident-tracking-current-dot', () => {
  const mockReact = jest.requireActual<typeof React>('react');
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native');

  return {
    __esModule: true,
    IncidentTrackingCurrentDot: ({ color }: { color: string }) =>
      mockReact.createElement(MockView, {
        testID: 'mock-incident-tracking-current-dot',
        accessibilityHint: color,
      }),
  };
});

const CREATED_AT_FIXTURE = '2026-12-03T12:00:00.000Z';
const CREATED_AT_FORMATTED = '3 de diciembre de 2026';

const MAIN_PATH_STATUSES: IncidentStatus[] = [
  'reported',
  'validated',
  'assigned',
  'in_progress',
  'resolved',
  'closed',
];

async function renderTimeline(status: IncidentStatus, createdAt = CREATED_AT_FIXTURE) {
  await render(<IncidentTrackingTimeline status={status} createdAt={createdAt} />);
}

function getStepRow(status: IncidentStatus) {
  return screen.getByTestId(`incident-tracking-step-${status}`);
}

describe('IncidentTrackingTimeline', () => {
  it('renderiza el contenedor principal', async () => {
    await renderTimeline('reported');

    expect(screen.getByTestId('incident-tracking-timeline')).toBeOnTheScreen();
  });

  describe('estado reported', () => {
    it('muestra 6 filas con el primer paso en curso y el resto pendientes', async () => {
      await renderTimeline('reported');

      const timeline = screen.getByTestId('incident-tracking-timeline');
      expect(within(timeline).getAllByTestId(/^incident-tracking-step-/)).toHaveLength(6);
      expect(getStepRow('reported')).toHaveProp(
        'accessibilityLabel',
        `Paso 1 de 6, ${STATUS_LABELS.reported}, en curso`,
      );
      MAIN_PATH_STATUSES.slice(1).forEach((status, index) => {
        expect(getStepRow(status)).toHaveProp(
          'accessibilityLabel',
          `Paso ${index + 2} de 6, ${STATUS_LABELS[status]}, pendiente`,
        );
      });
    });

    it('muestra 5 segmentos, uno por cada paso excepto el último', async () => {
      await renderTimeline('reported');

      const segments = screen.getAllByTestId(/^incident-tracking-segment-/);
      expect(segments).toHaveLength(5);
      expect(screen.queryByTestId('incident-tracking-segment-closed')).toBeNull();
    });

    it('colorea el primer segmento y deja grises los siguientes', async () => {
      await renderTimeline('reported');

      expect(screen.getByTestId('incident-tracking-segment-reported')).toHaveProp(
        'className',
        expect.stringContaining(PENDING_SEGMENT_CLASS),
      );
      expect(screen.getByTestId('incident-tracking-segment-validated')).toHaveProp(
        'className',
        expect.stringContaining(PENDING_SEGMENT_CLASS),
      );
    });

    it('muestra la fecha de creación formateada solo en la fila de reported', async () => {
      await renderTimeline('reported');

      expect(within(getStepRow('reported')).getByText(CREATED_AT_FORMATTED)).toBeOnTheScreen();
      MAIN_PATH_STATUSES.slice(1).forEach((status) => {
        expect(within(getStepRow(status)).queryByText(/de \d{4}$/)).toBeNull();
      });
    });
  });

  describe('estado in_progress', () => {
    it('marca 3 pasos completados, 1 en curso y 2 pendientes', async () => {
      await renderTimeline('in_progress');

      expect(getStepRow('reported')).toHaveProp(
        'accessibilityLabel',
        `Paso 1 de 6, ${STATUS_LABELS.reported}, completado`,
      );
      expect(getStepRow('validated')).toHaveProp(
        'accessibilityLabel',
        `Paso 2 de 6, ${STATUS_LABELS.validated}, completado`,
      );
      expect(getStepRow('assigned')).toHaveProp(
        'accessibilityLabel',
        `Paso 3 de 6, ${STATUS_LABELS.assigned}, completado`,
      );
      expect(getStepRow('in_progress')).toHaveProp(
        'accessibilityLabel',
        `Paso 4 de 6, ${STATUS_LABELS.in_progress}, en curso`,
      );
      expect(getStepRow('resolved')).toHaveProp(
        'accessibilityLabel',
        `Paso 5 de 6, ${STATUS_LABELS.resolved}, pendiente`,
      );
      expect(getStepRow('closed')).toHaveProp(
        'accessibilityLabel',
        `Paso 6 de 6, ${STATUS_LABELS.closed}, pendiente`,
      );
    });

    it('colorea los segmentos hasta alcanzar in_progress y deja grises los posteriores', async () => {
      await renderTimeline('in_progress');

      expect(screen.getByTestId('incident-tracking-segment-reported')).toHaveStyle({
        backgroundColor: IncidentStatusColors.reported,
      });
      expect(screen.getByTestId('incident-tracking-segment-validated')).toHaveStyle({
        backgroundColor: IncidentStatusColors.validated,
      });
      expect(screen.getByTestId('incident-tracking-segment-assigned')).toHaveStyle({
        backgroundColor: IncidentStatusColors.assigned,
      });
      expect(screen.getByTestId('incident-tracking-segment-in_progress')).toHaveProp(
        'className',
        expect.stringContaining(PENDING_SEGMENT_CLASS),
      );
      expect(screen.getByTestId('incident-tracking-segment-resolved')).toHaveProp(
        'className',
        expect.stringContaining(PENDING_SEGMENT_CLASS),
      );
    });

    it('no muestra la fecha de creación fuera de la fila de reported', async () => {
      await renderTimeline('in_progress');

      expect(screen.queryByText(CREATED_AT_FORMATTED)).toBeOnTheScreen();
      MAIN_PATH_STATUSES.filter((status) => status !== 'reported').forEach((status) => {
        expect(within(getStepRow(status)).queryByText(CREATED_AT_FORMATTED)).toBeNull();
      });
    });
  });

  describe('estado closed', () => {
    it('marca los 5 primeros pasos como completados y el último en curso', async () => {
      await renderTimeline('closed');

      MAIN_PATH_STATUSES.slice(0, 5).forEach((status, index) => {
        expect(getStepRow(status)).toHaveProp(
          'accessibilityLabel',
          `Paso ${index + 1} de 6, ${STATUS_LABELS[status]}, completado`,
        );
      });
      expect(getStepRow('closed')).toHaveProp(
        'accessibilityLabel',
        `Paso 6 de 6, ${STATUS_LABELS.closed}, en curso`,
      );
    });

    it('muestra un único punto en curso', async () => {
      await renderTimeline('closed');

      expect(screen.getAllByTestId('mock-incident-tracking-current-dot')).toHaveLength(1);
    });
  });

  describe('estado rejected', () => {
    it('muestra solo 2 filas: reportada completada y rechazada', async () => {
      await renderTimeline('rejected');

      const timeline = screen.getByTestId('incident-tracking-timeline');
      expect(within(timeline).getAllByTestId(/^incident-tracking-step-/)).toHaveLength(2);
      expect(getStepRow('reported')).toHaveProp(
        'accessibilityLabel',
        'Paso 1 de 2, Reportada, completado',
      );
      expect(getStepRow('rejected')).toHaveProp(
        'accessibilityLabel',
        'Paso 2 de 2, Rechazada, rechazada',
      );
    });

    it('tiene un único segmento coloreado con el color de reportada', async () => {
      await renderTimeline('rejected');

      expect(screen.getAllByTestId(/^incident-tracking-segment-/)).toHaveLength(1);
      expect(screen.getByTestId('incident-tracking-segment-reported')).toHaveStyle({
        backgroundColor: IncidentStatusColors.reported,
      });
    });

    it('no muestra punto en curso', async () => {
      await renderTimeline('rejected');

      expect(screen.queryByTestId('mock-incident-tracking-current-dot')).toBeNull();
    });
  });

  describe('estado reopened', () => {
    it('muestra 6 filas sin fila de reopened ni ninguna en curso', async () => {
      await renderTimeline('reopened');

      const timeline = screen.getByTestId('incident-tracking-timeline');
      expect(within(timeline).getAllByTestId(/^incident-tracking-step-/)).toHaveLength(6);
      expect(screen.queryByTestId('incident-tracking-step-reopened')).toBeNull();
      expect(screen.queryByTestId('mock-incident-tracking-current-dot')).toBeNull();
      expect(screen.queryByText(/en curso/)).toBeNull();
    });

    it('marca reportada y validada como completadas y el resto como pendientes', async () => {
      await renderTimeline('reopened');

      expect(getStepRow('reported')).toHaveProp(
        'accessibilityLabel',
        `Paso 1 de 6, ${STATUS_LABELS.reported}, completado`,
      );
      expect(getStepRow('validated')).toHaveProp(
        'accessibilityLabel',
        `Paso 2 de 6, ${STATUS_LABELS.validated}, completado`,
      );
      MAIN_PATH_STATUSES.slice(2).forEach((status, index) => {
        expect(getStepRow(status)).toHaveProp(
          'accessibilityLabel',
          `Paso ${index + 3} de 6, ${STATUS_LABELS[status]}, pendiente`,
        );
      });
    });
  });

  describe('mensajes de cada paso', () => {
    it.each(MAIN_PATH_STATUSES)('la fila "%s" muestra su mensaje de INCIDENT_TRACKING_MESSAGES', async (status) => {
      await renderTimeline(status);

      expect(
        within(getStepRow(status)).getByText(INCIDENT_TRACKING_MESSAGES[status]),
      ).toBeOnTheScreen();
    });

    it('la rama rechazada muestra los mensajes de reportada y rechazada', async () => {
      await renderTimeline('rejected');

      expect(
        within(getStepRow('reported')).getByText(INCIDENT_TRACKING_MESSAGES.reported),
      ).toBeOnTheScreen();
      expect(
        within(getStepRow('rejected')).getByText(INCIDENT_TRACKING_MESSAGES.rejected),
      ).toBeOnTheScreen();
    });
  });

  describe('fecha de creación inválida', () => {
    it('no muestra ninguna fecha y no lanza error', async () => {
      await renderTimeline('reported', 'invalid');

      expect(getStepRow('reported')).toBeOnTheScreen();
      expect(within(getStepRow('reported')).queryByText(/de \d{4}$/)).toBeNull();
    });
  });

  it('los pasos pendientes usan el anillo gris del tema', async () => {
    await renderTimeline('reported');

    const pendingRings = screen.getAllByTestId('incident-tracking-pending-ring', {
      includeHiddenElements: true,
    });
    expect(pendingRings.length).toBeGreaterThan(0);
    pendingRings.forEach((ring) => {
      expect(ring).toHaveProp('className', expect.stringContaining(PENDING_RING_CLASS));
    });
  });
});
