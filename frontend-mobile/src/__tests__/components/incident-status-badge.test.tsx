/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';

import {
  IncidentStatusBadge,
  IncidentStatusText,
  STATUS_LABELS,
} from '@/components/incident-status-badge';
import { IncidentStatusColors } from '@/constants/theme';
import { type IncidentStatus } from '@/types/incident';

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

describe('IncidentStatusBadge', () => {
  it.each(ALL_INCIDENT_STATUSES)(
    'muestra la etiqueta exacta de STATUS_LABELS para el estado "%s"',
    async (status) => {
      await render(<IncidentStatusBadge status={status} />);

      expect(screen.getByText(STATUS_LABELS[status])).toBeOnTheScreen();
    }
  );

  it.each([
    ['reported', 'Reportada'],
    ['rejected', 'Rechazada'],
    ['validated', 'Validada'],
    ['assigned', 'Asignada'],
    ['in_progress', 'En curso'],
    ['resolved', 'Resuelta'],
    ['reopened', 'Reabierta'],
    ['closed', 'Cerrada'],
  ] as const)('el estado "%s" se muestra como texto "%s"', async (status, expectedLabel) => {
    await render(<IncidentStatusBadge status={status} />);

    expect(screen.getByText(expectedLabel)).toBeOnTheScreen();
  });
});

describe('IncidentStatusText', () => {
  it('muestra solo la etiqueta del estado en su color, sin pastilla', async () => {
    await render(<IncidentStatusText status="in_progress" />);

    const statusText = screen.getByText(STATUS_LABELS.in_progress);
    expect(statusText).toHaveStyle({ color: IncidentStatusColors.in_progress });
    expect(statusText.parent?.props.style).toBeUndefined();
  });
});
