/// <reference types="jest" />
import { INCIDENT_TRACKING_MESSAGES } from '@/constants/incident-tracking-messages';
import type { IncidentStatus } from '@/types/incident';

const ALL_STATUSES: IncidentStatus[] = [
  'reported',
  'validated',
  'assigned',
  'in_progress',
  'resolved',
  'closed',
  'rejected',
  'reopened',
];

describe('INCIDENT_TRACKING_MESSAGES', () => {
  it('tiene un mensaje para cada uno de los 8 estados y no tiene claves extra', () => {
    expect(Object.keys(INCIDENT_TRACKING_MESSAGES).sort()).toEqual([...ALL_STATUSES].sort());
  });

  it.each(ALL_STATUSES)('el estado %s tiene un mensaje no vacío', (status) => {
    const message = INCIDENT_TRACKING_MESSAGES[status];

    expect(typeof message).toBe('string');
    expect(message.trim().length).toBeGreaterThan(0);
  });
});
