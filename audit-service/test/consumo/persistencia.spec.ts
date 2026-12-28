import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';
import { PersistirEventoService } from '../../src/consumo/services/persistir-evento.service.js';
import { validarEvento } from '../../src/consumo/validacion/validar-evento.js';
import { eventoPrueba, propiedadesPrueba } from './eventos-prueba.js';

describe('Persistencia del evento validado', () => {
  it.each([
    ['incident.created', 'creacion'], ['incident.status_changed', 'cambio_estado'],
    ['incident.priority_changed', 'cambio_prioridad'], ['incident.assignment_changed', 'cambio_asignacion'],
    ['incident.images_added', 'imagenes_agregadas'],
  ] as const)('traduce %s y conserva cambios y motivo', async (action, accionSql) => {
    const entrada = eventoPrueba(action); const evento = validarEvento(Buffer.from(JSON.stringify(entrada)), propiedadesPrueba(entrada));
    const insertar = vi.fn().mockResolvedValue({});
    const servicio = new PersistirEventoService({ eventoAuditoria: { create: insertar } } as unknown as PrismaService);
    await servicio.insertar(evento);
    expect(insertar).toHaveBeenCalledWith({ data: expect.objectContaining({ action: accionSql, changes: evento.changes, reasonText: evento.reason?.text ?? null, reasonTruncated: evento.reason?.truncated ?? false }) });
    expect(insertar.mock.calls[0]![0].data).not.toHaveProperty('receivedAt');
  });
  it('inserta el evento completo dejando receivedAt a SQL y espera su commit', async () => {
    const entrada = eventoPrueba();
    const evento = validarEvento(Buffer.from(JSON.stringify(entrada)), propiedadesPrueba(entrada));
    let confirmar!: (valor: unknown) => void;
    const insertar = vi.fn(() => new Promise(resolve => { confirmar = resolve; }));
    const servicio = new PersistirEventoService({ eventoAuditoria: { create: insertar } } as unknown as PrismaService);
    let terminado = false;
    const pendiente = servicio.insertar(evento).then(resultado => { terminado = true; return resultado; });
    await Promise.resolve();
    expect(terminado).toBe(false);
    expect(insertar).toHaveBeenCalledWith({ data: {
      eventId: evento.eventId, schemaVersion: 1, incidentId: evento.incidentId, incidentVersion: 1n,
      action: 'cambio_prioridad', actorType: 'user', actorId: evento.actor.id, actorRole: 'admin',
      occurredAt: new Date(evento.occurredAt), correlationId: evento.correlationId,
      reasonText: 'Cambio confirmado', reasonTruncated: false, changes: evento.changes,
    } });
    const fila = { eventId: evento.eventId, receivedAt: new Date() };
    confirmar(fila);
    await expect(pendiente).resolves.toBe(fila);
  });
  it('propaga errores SQL incluidos resultados inciertos sin reinsertar', async () => {
    const entrada = eventoPrueba(); const evento = validarEvento(Buffer.from(JSON.stringify(entrada)), propiedadesPrueba(entrada));
    const error = new Error('resultado incierto');
    const insertar = vi.fn().mockRejectedValue(error);
    const servicio = new PersistirEventoService({ eventoAuditoria: { create: insertar } } as unknown as PrismaService);
    await expect(servicio.insertar(evento)).rejects.toBe(error);
    expect(insertar).toHaveBeenCalledOnce();
  });
});
