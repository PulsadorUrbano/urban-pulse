import { describe, it, expect, vi, afterEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { ClienteAuditoriaService } from '../../src/consultas-auditoria/cliente-auditoria.service.js';
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const item = { eventId: id, incidentId: id, incidentVersion: 1, action: 'incident.priority_changed', actor: { type: 'service', id: 'backend.priority' }, occurredAt: '2026-12-13T00:00:00.000Z', receivedAt: '2026-12-13T00:01:00.000Z' };
const pagina = { items: [item], limit: 20, nextCursor: null, coverageStartedAt: null, consistency: 'eventual' };
const cliente = () => new ClienteAuditoriaService(new ConfigService({ AUDIT_QUERY_ENABLED: 'true', AUDIT_INTERNAL_TOKEN: Buffer.alloc(32, 1).toString('base64url'), AUDIT_SERVICE_URL: 'https://audit.test' }));
afterEach(() => vi.unstubAllGlobals());
describe('Límite de confianza de respuestas internas', () => {
  it('solo devuelve listado validado con campos del contrato', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(pagina))));
    expect(await cliente().consultar('events', new URLSearchParams(), id)).toEqual(pagina);
  });
  it.each([{ ...pagina, secreto: 'privado' }, { ...pagina, items: [{ ...item, email: 'privado' }] }, { ...pagina, items: [{ ...item, incidentVersion: 9007199254740992 }] }, { ...pagina, consistency: 'complete' }, { ...pagina, items: [{ ...item, actor: { type: 'service', id: 'otro' } }] }])('rechaza respuesta fuera de contrato %#', async respuesta => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(respuesta))));
    await expect(cliente().consultar('events', new URLSearchParams(), id)).rejects.toMatchObject({ status: 503 });
  });
  it('detalle conserva original y rechaza identidad ajena', async () => {
    const evento = { ...item, schemaVersion: 1, correlationId: id, reason: { text: 'Cambio', truncated: false }, changes: { priority: { before: 'low', after: 'high' } } };
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(JSON.stringify(evento))));
    expect(await cliente().consultar('events/' + id, new URLSearchParams(), id)).toEqual(evento);
    await expect(cliente().consultar('events/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', new URLSearchParams(), id)).rejects.toMatchObject({ status: 503 });
  });
});
