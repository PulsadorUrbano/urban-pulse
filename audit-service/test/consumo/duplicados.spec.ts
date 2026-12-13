import { describe, expect, it, vi } from 'vitest';
import type { EventoAuditoria } from '../../src/generated/prisma/client.js';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';
import { canonico, PersistirEventoService } from '../../src/consumo/services/persistir-evento.service.js';
import { DetectarHuecosService } from '../../src/consumo/services/detectar-huecos.service.js';
import { validarEvento } from '../../src/consumo/validacion/validar-evento.js';
import { eventoPrueba, IDS, propiedadesPrueba } from './eventos-prueba.js';

function preparar() {
  const entrada = eventoPrueba(); const evento = validarEvento(Buffer.from(JSON.stringify(entrada)), propiedadesPrueba(entrada));
  const fila: EventoAuditoria = {
    schemaVersion: 1, eventId: evento.eventId, incidentId: evento.incidentId, incidentVersion: 1n,
    action: 'cambio_prioridad', actorType: 'user', actorId: IDS[2], actorRole: 'admin',
    occurredAt: new Date(evento.occurredAt), receivedAt: new Date('2026-12-13T10:01:00Z'), correlationId: IDS[3],
    reasonText: 'Cambio confirmado', reasonTruncated: false, changes: { priority: { after: 'high', before: 'low' } },
  };
  const insertar = vi.fn().mockRejectedValue({ code: 'P2002' });
  const leer = vi.fn().mockResolvedValue([fila]);
  const servicio = new PersistirEventoService({ eventoAuditoria: { create: insertar, findMany: leer } } as unknown as PrismaService);
  return { evento, fila, insertar, leer, servicio };
}
describe('Conciliación de eventos', () => {
  it('reconoce igualdad semántica y conserva la fila original/receivedAt', async () => {
    const { evento, fila, servicio, leer } = preparar(); const original = structuredClone(fila);
    await expect(servicio.procesar(evento)).resolves.toBe('DUPLICADO');
    expect(fila).toEqual(original);
    expect(leer).toHaveBeenCalledOnce();
  });
  it('coordina duplicados concurrentes con la restricción, sin consultar antes', async () => {
    const { evento, servicio, insertar, leer } = preparar();
    insertar.mockResolvedValueOnce({});
    expect(await Promise.all([servicio.procesar(evento), servicio.procesar(evento)])).toEqual(['INSERTADO', 'DUPLICADO']);
    expect(insertar).toHaveBeenCalledTimes(2);
    expect(leer).toHaveBeenCalledOnce();
  });
  it('distingue UUID alterado de otro UUID para la misma versión', async () => {
    const { evento, servicio, fila } = preparar();
    fila.reasonText = 'Otro motivo';
    await expect(servicio.procesar(evento)).resolves.toBe('CONFLICTO_EVENTO');
    fila.eventId = IDS[3];
    await expect(servicio.procesar(evento)).resolves.toBe('CONFLICTO_VERSION');
  });
  it('da prioridad al conflicto de identidad si hay dos filas colisionando', async () => {
    const { evento, servicio, fila, leer } = preparar();
    leer.mockResolvedValue([{ ...fila, eventId: IDS[3] }, { ...fila, incidentId: IDS[2] }]);
    await expect(servicio.procesar(evento)).resolves.toBe('CONFLICTO_EVENTO');
  });
  it('propaga lecturas fallidas o ausentes y errores distintos de unicidad', async () => {
    const { evento, servicio, leer, insertar } = preparar(); const error = new Error('no disponible');
    leer.mockRejectedValueOnce(error);
    await expect(servicio.procesar(evento)).rejects.toBe(error);
    leer.mockResolvedValueOnce([]);
    await expect(servicio.procesar(evento)).rejects.toMatchObject({ code: 'P2002' });
    insertar.mockRejectedValueOnce(error); leer.mockClear();
    await expect(servicio.procesar(evento)).rejects.toBe(error);
    expect(leer).not.toHaveBeenCalled();
  });
  it('no altera el orden de arrays ni ignora tipos, motivo o identidad', () => {
    expect(canonico({ b: ['x', 'y'], a: 1 })).toBe(canonico({ a: 1, b: ['x', 'y'] }));
    expect(canonico(['x', 'y'])).not.toBe(canonico(['y', 'x']));
    expect(canonico(1)).not.toBe(canonico('1'));
  });
  it('obtiene intervalos sin expandir cada versión ni suponer huecos posteriores', async () => {
    const consultar = vi.fn().mockResolvedValue([{ desde: 1n, hasta: 2n }, { desde: 4n, hasta: 9007199254740990n }]);
    const servicio = new DetectarHuecosService({ $queryRaw: consultar } as unknown as PrismaService);
    await expect(servicio.detectar(IDS[0])).resolves.toEqual([{ desde: 1, hasta: 2 }, { desde: 4, hasta: 9007199254740990 }]);
    expect(consultar.mock.calls[0][1]).toBe(IDS[0]);
    consultar.mockResolvedValue([]);
    await expect(servicio.detectar(IDS[0])).resolves.toEqual([]);
  });
});
