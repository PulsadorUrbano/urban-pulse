import { expect, it } from 'vitest';
import { loadMockAssignment, MOCK_INCIDENT_ID } from '../../mocks/assignment-mock';
import type { BackendUser } from '../../types/user';
import { getIncidentStatusActions } from '../../utils/incident-status-actions';

const user: BackendUser = { id: 'tech', username: 'tech', email: 'tech@example.test', phone: null, role: 'technician', source: 'backend' };
const incident = { ...loadMockAssignment(MOCK_INCIDENT_ID).incident, technicianId: user.id, teamId: 'team', departmentId: 'dept' };

it('el técnico asignado solo puede iniciar y resolver, no cerrar', () => {
  expect(getIncidentStatusActions(user, { ...incident, status: 'assigned' })).toEqual(['in_progress']);
  expect(getIncidentStatusActions(user, { ...incident, status: 'in_progress' })).toEqual(['resolved']);
  expect(getIncidentStatusActions(user, { ...incident, status: 'resolved' })).toEqual([]);
});

it.each(['admin', 'administrative', 'department'] as const)('no permite reparación técnica a %s y respeta cierre autorizado', (role) => {
  expect(getIncidentStatusActions({ ...user, role }, { ...incident, status: 'assigned' })).toEqual([]);
  expect(getIncidentStatusActions({ ...user, role }, { ...incident, status: 'resolved' })).toEqual(['closed', 'reopened']);
  expect(getIncidentStatusActions({ ...user, role }, { ...incident, status: 'closed' })).toEqual(role === 'department' ? [] : ['reopened']);
});

it.each(['team', 'analyst', 'auditor', 'civic'] as const)('no muestra ninguna acción a %s', (role) => {
  expect(getIncidentStatusActions({ ...user, role }, { ...incident, status: 'assigned' })).toEqual([]);
  expect(getIncidentStatusActions({ ...user, role }, { ...incident, status: 'resolved' })).toEqual([]);
});
