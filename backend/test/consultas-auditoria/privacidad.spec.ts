import { describe, it, expect } from 'vitest';
import { ignorarTelemetriaAuditoria } from '../../src/consultas-auditoria/privacidad.js';
describe('Privacidad de las consultas en telemetría automática', () => {
  it.each([
    '/audit',
    '/audit/events?actorId=reservado&cursor=reservado',
    '/audit/events/identificador',
    '/audit/statistics?from=2026-01-01',
    '/AUDIT/events',
    '/internal/metrics',
    '/internal/metrics?secreto=reservado',
    '/internal/incidents/identificador/recipients?notice=created',
    '/internal/push-tokens',
  ])('excluye %s', (originalUrl) => {
    expect(ignorarTelemetriaAuditoria({ originalUrl })).toBe(true);
  });
  it('admite url como fuente si el adaptador no aporta originalUrl', () =>
    expect(ignorarTelemetriaAuditoria({ url: '/audit/events' })).toBe(true));
  it.each([
    null,
    {},
    { url: '/health' },
    { originalUrl: '/incidents?limit=20' },
    { originalUrl: '/auditoria' },
    { originalUrl: '/audit-other' },
    { originalUrl: '/internal-other' },
  ])('conserva política de otras rutas %j', (req) => {
    expect(ignorarTelemetriaAuditoria(req)).toBe(false);
  });
});
