import { ACCIONES_AUDITORIA, type EventoAuditoria, type IndicadoresAuditoria } from '../../types/auditoria';

export const EVENTO: EventoAuditoria = {
  schemaVersion: 1, eventId: '00000000-0000-4000-8000-000000000001',
  incidentId: '00000000-0000-4000-8000-000000000002', incidentVersion: 3,
  action: 'incident.priority_changed', actor: { type: 'service', id: 'backend.priority' },
  occurredAt: '2026-12-14T12:00:00.000Z', receivedAt: '2026-12-14T12:00:01.000Z',
  correlationId: '00000000-0000-4000-8000-000000000003', reason: { text: 'Cambio automático', truncated: false },
  changes: { priority: { before: 'low', after: 'high' } },
};
export const INDICADORES: IndicadoresAuditoria = {
  total: 0, byAction: ACCIONES_AUDITORIA.map((action) => ({ action, count: 0 })),
  series: [{ start: '2026-12-14T00:00:00.000Z', end: '2026-12-15T00:00:00.000Z', count: 0 }],
  from: '2026-12-14', to: '2026-12-14', granularity: 'day', coverageStartedAt: null, consistency: 'eventual',
};
