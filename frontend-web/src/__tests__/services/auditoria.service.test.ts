import { afterEach, expect, it, vi } from 'vitest';

import { consultarEventos, consultarDetalle, consultarIndicadores, ErrorAuditoria } from '../../services/auditoria.service';
import { canUseWebPanel } from '../../services/auth.service';
import { isUserRole } from '../../services/token.service';
import { isAdministrativeRole, puedeConsultarAuditoria } from '../../types/user';
import { flushPromises } from '../hooks/hook-harness';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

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

it('el timeout cubre también un cuerpo que no termina de llegar', async () => {
  const plazo = new AbortController();
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(plazo.signal);
  vi.stubGlobal('fetch', vi.fn((_url, opciones: RequestInit) => {
    const respuesta = Response.json({});
    vi.spyOn(respuesta, 'json').mockImplementation(() => new Promise((_resolve, reject) => {
      opciones.signal?.addEventListener('abort', () => reject(new Error('lectura interrumpida')), { once: true });
    }));
    return Promise.resolve(respuesta);
  }));
  const consulta = consultarEventos('jwt', {}, 20);
  await flushPromises(); plazo.abort();
  await expect(consulta).rejects.toMatchObject({ estado: 503, codigo: 'AUDIT_UNAVAILABLE' });
});

it('la cancelación del llamador se conserva y no persiste eventos ni motivos en el navegador', async () => {
  const guardar = vi.fn();
  vi.stubGlobal('localStorage', { setItem: guardar }); vi.stubGlobal('sessionStorage', { setItem: guardar });
  const cancelacion = new AbortController(); cancelacion.abort();
  await expect(consultarEventos('jwt', {}, 20, undefined, cancelacion.signal)).rejects.toMatchObject({ name: 'AbortError' });
  expect(guardar).not.toHaveBeenCalled();
});
