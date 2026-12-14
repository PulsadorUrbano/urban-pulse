import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { useDetalleAuditoria } from '../../hooks/use-detalle-auditoria';
import { ErrorAuditoria } from '../../services/auditoria.service';
import type { EventoAuditoria } from '../../types/auditoria';
import { EVENTO } from '../fixtures/auditoria';
import { createHookHarness, deferred, flushPromises } from './hook-harness';

const dobles = vi.hoisted(() => ({ estado: vi.fn(), efecto: vi.fn(), consulta: vi.fn() }));
vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(), useState: dobles.estado, useEffect: dobles.efecto }));
vi.mock('../../services/auditoria.service', async (original) => ({
  ...await original<typeof import('../../services/auditoria.service')>(), consultarDetalle: dobles.consulta,
}));
let arnes: ReturnType<typeof createHookHarness>;
beforeEach(() => {
  vi.clearAllMocks(); arnes = createHookHarness();
  dobles.estado.mockImplementation(arnes.useState); dobles.efecto.mockImplementation(arnes.useEffect);
});
afterEach(() => arnes.unmount());
it('ignora detalle anterior y cancela al cerrar', async () => {
  const anterior = deferred<EventoAuditoria>(); const actual = deferred<EventoAuditoria>();
  dobles.consulta.mockReturnValueOnce(anterior.promise).mockReturnValueOnce(actual.promise);
  const invalidar = vi.fn();
  arnes.render(() => useDetalleAuditoria('jwt', 'anterior', invalidar));
  let vista = arnes.render(() => useDetalleAuditoria('jwt', 'actual', invalidar));
  expect(vista.resultado).toBeNull();
  actual.resolve(EVENTO); await flushPromises();
  anterior.resolve({ ...EVENTO, eventId: 'anterior' }); await flushPromises();
  vista = arnes.render(() => useDetalleAuditoria('jwt', 'actual', invalidar));
  expect(vista.resultado?.datos?.eventId).toBe(EVENTO.eventId);
  arnes.unmount(); expect(dobles.consulta.mock.calls[1][2].aborted).toBe(true);
});
it('404 es error de detalle con reintento; 403 se propaga al dashboard', async () => {
  const invalidar = vi.fn((error) => error.estado === 403);
  dobles.consulta.mockRejectedValueOnce(new ErrorAuditoria(404)).mockRejectedValueOnce(new ErrorAuditoria(403));
  const render = () => arnes.render(() => useDetalleAuditoria('jwt', EVENTO.eventId, invalidar));
  render(); await flushPromises();
  expect(render().resultado?.error).toMatchObject({ estado: 404 });
  render().reintentar(); render(); await flushPromises();
  expect(invalidar).toHaveBeenLastCalledWith(expect.objectContaining({ estado: 403 }));
});
