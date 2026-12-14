import { afterEach, expect, it, vi } from 'vitest';

import { consultarEventos, consultarDetalle, consultarIndicadores, ErrorAuditoria } from '../../services/auditoria.service';
import { canUseWebPanel } from '../../services/auth.service';
import { isUserRole } from '../../services/token.service';
import { isAdministrativeRole, puedeConsultarAuditoria } from '../../types/user';

afterEach(() => vi.unstubAllGlobals());

it('reconoce al auditor como lector independiente de administración y analyst', () => {
  expect(isUserRole('auditor')).toBe(true);
  expect(canUseWebPanel('auditor')).toBe(true);
  expect(isAdministrativeRole('auditor')).toBe(false);
  expect(puedeConsultarAuditoria('auditor')).toBe(true);
  expect(puedeConsultarAuditoria('admin')).toBe(true);
  for (const rol of ['analyst', 'administrative', 'department', 'team', 'technician', 'civic'] as const) {
    expect(puedeConsultarAuditoria(rol)).toBe(false);
  }
});

it('envía JWT, no-store, filtros únicos y no envía filtros vacíos', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({
    items: [], limit: 20, nextCursor: null, coverageStartedAt: null, consistency: 'eventual',
  }));
  vi.stubGlobal('fetch', fetch);
  await consultarEventos('jwt', { from: '2026-12-01', to: '2026-12-14' }, 20);
  const [url, opciones] = fetch.mock.calls[0];
  expect(url).toBe('/api/audit/events?from=2026-12-01&to=2026-12-14&limit=20');
  expect(opciones).toMatchObject({ cache: 'no-store', headers: { Authorization: 'Bearer jwt' } });
});

it.each([400, 401, 403, 404, 503])('conserva el estado %s sin convertirlo en datos vacíos', async (estado) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
    statusCode: estado, code: 'AUDIT_UNAVAILABLE', message: 'Consulta rechazada', correlationId: 'peticion',
  }, { status: estado })));
  await expect(consultarDetalle('jwt', 'evento')).rejects.toMatchObject({ estado, correlacion: 'peticion' });
});

it('red y respuesta inválida son errores sin respaldo simulado', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('red')));
  await expect(consultarEventos('jwt', {}, 20)).rejects.toMatchObject({ estado: 503 });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ items: [] })));
  await expect(consultarEventos('jwt', {}, 20)).rejects.toThrow('formato esperado');
});

it('no envía limit o cursor al consultar indicadores y rechaza sumas incoherentes', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ total: 3 }));
  vi.stubGlobal('fetch', fetch);
  await expect(consultarIndicadores('jwt', { from: '2026-12-01', to: '2026-12-14' }, 'week'))
    .rejects.toThrow();
  expect(fetch.mock.calls[0][0]).toBe('/api/audit/statistics?from=2026-12-01&to=2026-12-14&granularity=week');
  expect(new ErrorAuditoria(403).message).toContain('permiso');
});
