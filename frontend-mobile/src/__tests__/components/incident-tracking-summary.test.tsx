/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';

import { STATUS_LABELS } from '@/components/incident-status-badge';
import { IncidentTrackingSummary } from '@/components/incident-tracking-summary';
import { INCIDENT_TRACKING_MESSAGES } from '@/constants/incident-tracking-messages';
import { IncidentStatusColors } from '@/constants/theme';
import { type IncidentStatus } from '@/types/incident';
import { toTintColor } from '@/utils/color';

const ALL_INCIDENT_STATUSES: IncidentStatus[] = [
  'reported',
  'rejected',
  'validated',
  'assigned',
  'in_progress',
  'resolved',
  'reopened',
  'closed',
];

const REOPENED_NOTICE_TEXT = 'Tu incidencia se ha reabierto';

describe('IncidentTrackingSummary', () => {
  it.each([
    ['reported', 'Paso 1 de 6', '17%'],
    ['in_progress', 'Paso 4 de 6', '67%'],
    ['closed', 'Paso 6 de 6', '100%'],
    ['reopened', 'Paso 3 de 6', '50%'],
  ] as const)(
    'el estado "%s" muestra "%s" y una barra al %s',
    async (status, expectedStepText, expectedWidth) => {
      await render(<IncidentTrackingSummary status={status} />);

      expect(screen.getByTestId('incident-tracking-summary-step')).toHaveTextContent(
        expectedStepText,
      );
      expect(screen.getByTestId('incident-tracking-summary-progress-fill')).toHaveStyle({
        width: expectedWidth,
      });
    },
  );

  it('la rama rechazada muestra "Paso 2 de 2" y la barra al 100% sin mencionar "de 6"', async () => {
    await render(<IncidentTrackingSummary status="rejected" />);

    const stepText = screen.getByTestId('incident-tracking-summary-step');
    expect(stepText).toHaveTextContent('Paso 2 de 2');
    expect(stepText).not.toHaveTextContent('de 6');
    expect(screen.getByTestId('incident-tracking-summary-progress-fill')).toHaveStyle({
      width: '100%',
    });
  });

  it('el accessibilityLabel resume estado, paso actual y total', async () => {
    await render(<IncidentTrackingSummary status="in_progress" />);

    expect(screen.getByTestId('incident-tracking-summary')).toHaveProp(
      'accessibilityLabel',
      `Estado actual: ${STATUS_LABELS.in_progress}, paso 4 de 6`,
    );
  });

  it('el accessibilityLabel de la rama rechazada usa "paso 2 de 2"', async () => {
    await render(<IncidentTrackingSummary status="rejected" />);

    expect(screen.getByTestId('incident-tracking-summary')).toHaveProp(
      'accessibilityLabel',
      `Estado actual: ${STATUS_LABELS.rejected}, paso 2 de 2`,
    );
  });

  it('muestra el aviso de reapertura solo cuando el estado es "reopened"', async () => {
    await render(<IncidentTrackingSummary status="reopened" />);

    expect(screen.getByTestId('incident-tracking-summary-reopened-notice')).toBeOnTheScreen();
    expect(screen.getByText(REOPENED_NOTICE_TEXT)).toBeOnTheScreen();
  });

  it.each(ALL_INCIDENT_STATUSES.filter((status) => status !== 'reopened'))(
    'no muestra el aviso de reapertura para el estado "%s"',
    async (status) => {
      await render(<IncidentTrackingSummary status={status} />);

      expect(screen.queryByTestId('incident-tracking-summary-reopened-notice')).toBeNull();
      expect(screen.queryByText(REOPENED_NOTICE_TEXT)).toBeNull();
    },
  );

  it.each(ALL_INCIDENT_STATUSES)(
    'pinta el icono y la barra con el color de IncidentStatusColors para "%s"',
    async (status) => {
      await render(<IncidentTrackingSummary status={status} />);

      expect(screen.getByTestId('incident-tracking-summary-icon')).toHaveStyle({
        backgroundColor: IncidentStatusColors[status],
      });
      expect(screen.getByTestId('incident-tracking-summary-progress-fill')).toHaveStyle({
        backgroundColor: IncidentStatusColors[status],
      });
    },
  );

  it.each(ALL_INCIDENT_STATUSES)(
    'muestra la etiqueta de STATUS_LABELS y el mensaje de INCIDENT_TRACKING_MESSAGES para "%s"',
    async (status) => {
      await render(<IncidentTrackingSummary status={status} />);

      expect(screen.getByTestId('incident-tracking-summary-label')).toHaveTextContent(
        STATUS_LABELS[status],
      );
      expect(screen.getByTestId('incident-tracking-summary-message')).toHaveTextContent(
        INCIDENT_TRACKING_MESSAGES[status],
      );
    },
  );

  it('el aviso de reapertura usa el color de «reabierta» en clarito de fondo y en el texto', async () => {
    await render(<IncidentTrackingSummary status="reopened" />);

    expect(screen.getByTestId('incident-tracking-summary-reopened-notice')).toHaveStyle({
      backgroundColor: toTintColor(IncidentStatusColors.reopened),
    });
    expect(screen.getByText(REOPENED_NOTICE_TEXT)).toHaveStyle({
      color: IncidentStatusColors.reopened,
    });
  });

  it('se muestra como tarjeta y el fondo de la barra usa el token del tema', async () => {
    await render(<IncidentTrackingSummary status="validated" />);

    expect(screen.getByTestId('incident-tracking-summary')).toHaveProp(
      'className',
      expect.stringContaining('bg-surface'),
    );
    expect(screen.getByTestId('incident-tracking-summary-progress-fill').parent).toHaveProp(
      'className',
      expect.stringContaining('bg-element'),
    );
  });
});
