import { expect, it } from 'vitest';

import { esEventoAuditoria, esListadoAuditoria, esIndicadoresAuditoria } from '../../services/validacion-auditoria';
import { EVENTO, INDICADORES } from '../fixtures/auditoria';

it('valida evento original sin aceptar rol lector en el actor histórico ni enteros inseguros', () => {
  expect(esEventoAuditoria(EVENTO)).toBe(true);
  expect(esEventoAuditoria({ ...EVENTO, incidentVersion: Number.MAX_SAFE_INTEGER + 1 })).toBe(false);
  expect(esEventoAuditoria({ ...EVENTO, actor: { type: 'user', id: EVENTO.incidentId, role: 'auditor' } })).toBe(false);
  expect(esEventoAuditoria({ ...EVENTO, reason: { text: 'corto', truncated: true } })).toBe(false);
  expect(esEventoAuditoria({ ...EVENTO, changes: { priority: { after: 'high' } } })).toBe(false);
  expect(esEventoAuditoria({ ...EVENTO, changes: { priority: { before: 'low', after: 'inventada' } } })).toBe(false);
});
it('rechaza resumen con datos sensibles adicionales, cursor vacío o fecha imposible', () => {
  const resumen = { eventId: EVENTO.eventId, incidentId: EVENTO.incidentId, incidentVersion: EVENTO.incidentVersion,
    action: EVENTO.action, actor: EVENTO.actor, occurredAt: EVENTO.occurredAt, receivedAt: EVENTO.receivedAt };
  const base = { items: [resumen], limit: 20, nextCursor: null, coverageStartedAt: null, consistency: 'eventual' };
  expect(esListadoAuditoria(base)).toBe(true);
  expect(esListadoAuditoria({ ...base, items: [{ ...resumen, reason: 'dato indebido' }] })).toBe(false);
  expect(esListadoAuditoria({ ...base, nextCursor: '' })).toBe(false);
  expect(esListadoAuditoria({ ...base, items: [{ ...resumen, occurredAt: '2026-02-29T00:00:00.000Z' }] })).toBe(false);
});
it('comprueba semanas desde lunes, meses y cobertura de todos los intervalos recortados', () => {
  const base = { ...INDICADORES, from: '2026-12-13', to: '2026-12-15', granularity: 'week', series: [
    { start: '2026-12-13T00:00:00.000Z', end: '2026-12-14T00:00:00.000Z', count: 0 },
    { start: '2026-12-14T00:00:00.000Z', end: '2026-12-16T00:00:00.000Z', count: 0 },
  ] };
  expect(esIndicadoresAuditoria(base)).toBe(true);
  expect(esIndicadoresAuditoria({ ...base, series: [base.series[0]] })).toBe(false);
  expect(esIndicadoresAuditoria({ ...base, granularity: 'month', series: [
    { start: '2026-12-13T00:00:00.000Z', end: '2026-12-16T00:00:00.000Z', count: 0 },
  ] })).toBe(true);
});
