import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useDashboardAuditoria } from '../../hooks/use-dashboard-auditoria';
import { ErrorAuditoria } from '../../services/auditoria.service';
import type { ListadoAuditoria } from '../../types/auditoria';
import { INDICADORES } from '../fixtures/auditoria';
import { createHookHarness, deferred, flushPromises } from './hook-harness';

const dobles = vi.hoisted(() => ({ estado: vi.fn(), efecto: vi.fn(), ref: vi.fn(), callback: vi.fn(), consulta: vi.fn(), indicadores: vi.fn() }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(),
  useState: dobles.estado, useEffect: dobles.efecto, useRef: dobles.ref, useCallback: dobles.callback,
}));
vi.mock('../../services/auditoria.service', async (original) => ({
  ...await original<typeof import('../../services/auditoria.service')>(), consultarEventos: dobles.consulta, consultarIndicadores: dobles.indicadores,
}));
let arnes: ReturnType<typeof createHookHarness>;
const vacio: ListadoAuditoria = { items: [], limit: 20, nextCursor: 'opaco', coverageStartedAt: null, consistency: 'eventual' };
beforeEach(() => {
  vi.clearAllMocks(); arnes = createHookHarness();
  dobles.estado.mockImplementation(arnes.useState); dobles.efecto.mockImplementation(arnes.useEffect);
  dobles.ref.mockImplementation((inicial: unknown) => arnes.useMemo(() => ({ current: inicial }), []));
  dobles.callback.mockImplementation((fn: () => void, deps: unknown[]) => arnes.useMemo(() => fn, deps));
  dobles.consulta.mockImplementation(() => new Promise(() => {}));
  dobles.indicadores.mockImplementation(() => new Promise(() => {}));
});

it('granularidad cambia solo estadísticas y comparte los filtros aplicados', () => {
  const render = () => arnes.render(() => useDashboardAuditoria('jwt', vi.fn()));
  render().cambiarGranularidad('week'); render();
  expect(dobles.consulta).toHaveBeenCalledTimes(1);
  expect(dobles.indicadores).toHaveBeenCalledTimes(2);
  expect(dobles.indicadores.mock.calls[1][2]).toBe('week');
  render().aplicar({ from: '2026-01-01', to: '2026-01-30', actorType: 'service' }); render();
  expect(dobles.consulta.mock.calls.at(-1)?.[1]).toEqual(dobles.indicadores.mock.calls.at(-1)?.[1]);
});
afterEach(() => arnes.unmount());

it('descarta la respuesta anterior al aplicar filtros y reinicia el cursor al refrescar', async () => {
  const anterior = deferred<ListadoAuditoria>(); const nueva = deferred<ListadoAuditoria>();
  dobles.consulta.mockReturnValueOnce(anterior.promise).mockReturnValueOnce(nueva.promise);
  const render = () => arnes.render(() => useDashboardAuditoria('jwt', vi.fn()));
  let vista = render();
  vista.aplicar({ from: '2026-01-01', to: '2026-01-03' });
  vista = render();
  expect(vista.listado).toBeNull();
  expect(dobles.consulta.mock.calls[0][4].aborted).toBe(true);
  nueva.resolve(vacio); await flushPromises();
  expect(render().listado?.datos).toEqual(vacio);
  anterior.resolve({ ...vacio, nextCursor: 'antiguo' }); await flushPromises();
  expect(render().listado?.datos?.nextCursor).toBe('opaco');
  render().siguiente(); render();
  expect(dobles.consulta.mock.calls.at(-1)?.[3]).toBe('opaco');
  render().actualizar(); vista = render();
  expect(dobles.consulta.mock.calls.at(-1)?.[3]).toBeUndefined();
  expect(vista.listado).toBeNull();
});

it.each([401, 403])('un %s retira datos y bloquea reintentos', async (codigo) => {
  const expirar = vi.fn();
  dobles.consulta.mockRejectedValueOnce(new ErrorAuditoria(codigo));
  const render = () => arnes.render(() => useDashboardAuditoria('jwt', expirar));
  render(); await flushPromises();
  const vista = render(); expect(vista.prohibido).toBe(true); expect(vista.listado).toBeNull();
  expect(expirar).toHaveBeenCalledTimes(codigo === 401 ? 1 : 0);
  vista.actualizar(); render();
  expect(dobles.consulta).toHaveBeenCalledTimes(1);
});

it('una petición pendiente desmontada no recupera datos de la sesión anterior', async () => {
  const pendiente = deferred<ListadoAuditoria>();
  dobles.consulta.mockReturnValue(pendiente.promise);
  arnes.render(() => useDashboardAuditoria('jwt', vi.fn()));
  arnes.unmount();
  expect(dobles.consulta.mock.calls[0][4].aborted).toBe(true);
  pendiente.resolve(vacio); await flushPromises();
});

it('un 403 de indicadores elimina también el historial y descarta su respuesta pendiente', async () => {
  const pendiente = deferred<ListadoAuditoria>();
  dobles.consulta.mockReturnValue(pendiente.promise);
  dobles.indicadores.mockRejectedValueOnce(new ErrorAuditoria(403));
  const render = () => arnes.render(() => useDashboardAuditoria('jwt', vi.fn()));
  render(); await flushPromises();
  pendiente.resolve(vacio); await flushPromises();
  const vista = render();
  expect(vista.prohibido).toBe(true); expect(vista.listado).toBeNull(); expect(vista.indicadores).toBeNull();
});

it('no mezcla indicadores anteriores al cambiar filtros o token', async () => {
  dobles.indicadores.mockResolvedValueOnce(INDICADORES);
  const expirar = vi.fn();
  const render = (token = 'jwt') => arnes.render(() => useDashboardAuditoria(token, expirar));
  render(); await flushPromises();
  expect(render().indicadores?.datos).toEqual(INDICADORES);
  render().aplicar({ from: '2026-01-01', to: '2026-01-31' });
  expect(render().indicadores).toBeNull();
  expect(render('otra-sesion').listado).toBeNull();
});

it('503 es error, el reintento retira el resultado anterior y puede recuperar un vacío real', async () => {
  dobles.consulta.mockRejectedValueOnce(new ErrorAuditoria(503)).mockResolvedValueOnce({ ...vacio, nextCursor: null });
  const render = () => arnes.render(() => useDashboardAuditoria('jwt', vi.fn()));
  render(); await flushPromises();
  expect(render().listado?.error).toMatchObject({ estado: 503 });
  render().actualizar(); expect(render().listado).toBeNull();
  await flushPromises();
  expect(render().listado?.datos?.items).toEqual([]);
  expect(render().listado?.error).toBeUndefined();
});
