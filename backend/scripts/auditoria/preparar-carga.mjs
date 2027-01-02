import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** Historia sintética fuera de medición; no simula operaciones HTTP históricas. */
export async function prepararCarga(entorno) {
  const ciudadano = await entorno.cuenta('civic');
  const admin = await entorno.cuenta('admin');
  const auditor = await entorno.cuenta('auditor');
  const incidencias = Array.from({ length: 1000 }, (_, i) => ({
    id: randomUUID(),
    title: `Carga auditoria ${i}`,
    civicId: ciudadano.id,
    status: 'validated',
    priority: 'low',
    versionAuditoria: 10n,
  }));
  // La restricción de ubicación se comprueba al commit, después de ambos lotes.
  await entorno.principal.$transaction([
    entorno.principal.incident.createMany({ data: incidencias }),
    entorno.principal.incidentLocation.createMany({
      data: incidencias.map((incidencia, indice) => ({
        incidentId: incidencia.id,
        latitude: 36.72 + indice * 0.000001,
        longitude: -4.42,
      })),
    }),
  ]);
  const { validateEvent: validarEvento } =
    await import('../../../audit-service/dist/consumer/validation/validate-event.js');
  const { PRISMA_ACTION: ACCION_PRISMA } =
    await import('../../../audit-service/dist/consumer/services/event-store.service.js');
  const filas = [];
  const detalles = [];
  const base = Date.now() - 86400000;
  for (const [indice, incidencia] of incidencias.entries()) {
    for (let version = 1; version <= 10; version++) {
      const action =
        version === 1
          ? 'incident.created'
          : version === 2
            ? 'incident.status_changed'
            : 'incident.priority_changed';
      const changes =
        version === 1
          ? Object.fromEntries(
              Object.entries({
                status: 'reported',
                priority: 'low',
                categoryId: null,
                urbanAssetId: null,
                departmentId: null,
                teamId: null,
                technicianId: null,
              }).map(([campo, after]) => [campo, { before: null, after }]),
            )
          : version === 2
            ? { status: { before: 'reported', after: 'validated' } }
            : {
                priority: {
                  before: version % 2 ? 'low' : 'medium',
                  after: version % 2 ? 'medium' : 'low',
                },
              };
      const actor =
        version === 1
          ? { type: 'user', id: ciudadano.id, role: 'civic' }
          : version > 2 && version % 2 === 0
            ? { type: 'service', id: 'backend.priority' }
            : { type: 'user', id: admin.id, role: 'admin' };
      const evento = {
        schemaVersion: 1,
        eventId: randomUUID(),
        incidentId: incidencia.id,
        incidentVersion: version,
        action,
        actor,
        occurredAt: new Date(base + indice * 10 + version).toISOString(),
        correlationId: randomUUID(),
        reason:
          version === 1
            ? null
            : { text: 'Historia sintetica de carga', truncated: false },
        changes,
      };
      validarEvento(Buffer.from(JSON.stringify(evento)), {
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        deliveryMode: 2,
        messageId: evento.eventId,
        correlationId: evento.correlationId,
        type: action,
      });
      filas.push({
        eventId: evento.eventId,
        schemaVersion: 1,
        incidentId: incidencia.id,
        incidentVersion: BigInt(version),
        action: ACCION_PRISMA[action],
        actorType: actor.type,
        actorId: actor.id,
        actorRole: actor.type === 'user' ? actor.role : null,
        occurredAt: new Date(evento.occurredAt),
        correlationId: evento.correlationId,
        reasonText: evento.reason?.text ?? null,
        reasonTruncated: false,
        changes,
      });
      if (version === 10) detalles.push(evento.eventId);
    }
  }
  for (let i = 0; i < filas.length; i += 250)
    await entorno.persistencia.eventoAuditoria.createMany({
      data: filas.slice(i, i + 250),
    });
  assert.equal(await entorno.principal.incident.count(), 1000);
  assert.equal(await entorno.principal.incidentLocation.count(), 1000);
  assert.equal(await entorno.persistencia.eventoAuditoria.count(), 10000);
  assert.equal(await entorno.principal.eventoOutboxAuditoria.count(), 0);
  const pagina = await entorno.peticion('/audit/events?limit=20', {
    token: auditor.token,
  });
  assert.equal(pagina.items.length, 20);
  assert.ok(pagina.nextCursor);
  const indicadores = await entorno.peticion('/audit/statistics', {
    token: auditor.token,
  });
  assert.equal(indicadores.total, 10000);
  const filtrada = await entorno.peticion(
    '/audit/events?action=incident.priority_changed&actorType=service&limit=20',
    { token: auditor.token },
  );
  assert.equal(filtrada.items.length, 20);
  return { admin, auditor, incidencias, detalles, cursor: pagina.nextCursor };
}
