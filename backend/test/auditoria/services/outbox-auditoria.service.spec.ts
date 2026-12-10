import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../src/prisma/prisma.service.js';
import { DbSyncService } from '../../../src/prisma/db-sync.service.js';
import type { Prisma } from '../../../src/generated/prisma/client.js';
import { AuditoriaModule } from '../../../src/auditoria/auditoria.module.js';
import { OutboxAuditoriaService } from '../../../src/auditoria/services/outbox-auditoria.service.js';
import type {
  ActorAuditoria,
  CambioAuditable,
} from '../../../src/auditoria/types/evento-auditoria.js';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor: ActorAuditoria = { type: 'user', id, role: 'administrative' };
const cambio: CambioAuditable = {
  action: 'incident.priority_changed',
  changes: { priority: { before: 'low', after: 'high' } },
};

function preparar(version = 1n) {
  const guardar = vi.fn().mockResolvedValue({});
  const actualizar = vi.fn().mockResolvedValue({ versionAuditoria: version });
  const consultar = vi.fn().mockResolvedValue([{ id }]);
  const tx = {
    incident: { update: actualizar },
    eventoOutboxAuditoria: { create: guardar },
    $queryRaw: consultar,
  } as unknown as Prisma.TransactionClient;
  return {
    servicio: new OutboxAuditoriaService(),
    tx,
    guardar,
    actualizar,
    consultar,
  };
}

describe('Outbox transaccional de auditoría', () => {
  it('se resuelve desde su módulo Nest sin acceder a bases ni mensajería', async () => {
    const modulo = await Test.createTestingModule({
      imports: [AuditoriaModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(DbSyncService)
      .useValue({})
      .overrideProvider(ConfigService)
      .useValue(new ConfigService({ AUDIT_PUBLISHER_ENABLED: 'false' }))
      .compile();
    expect(modulo.get(OutboxAuditoriaService)).toBeInstanceOf(
      OutboxAuditoriaService,
    );
    await modulo.close();
  });

  it('bloquea la incidencia con parámetro UUID y rechaza una fila ausente', async () => {
    const p = preparar();
    await p.servicio.bloquear(p.tx, id);
    expect(p.consultar.mock.calls[0][1]).toBe(id);
    expect(p.consultar.mock.calls[0][0].join('')).toContain('FOR UPDATE');
    p.consultar.mockResolvedValue([]);
    await expect(p.servicio.bloquear(p.tx, id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('guarda UUID, versión y cuerpo v1 en el cliente transaccional recibido', async () => {
    const p = preparar(12n);
    const evento = await p.servicio.registrar(
      p.tx,
      id,
      actor,
      cambio,
      '  Riesgo vial  ',
    );
    expect(evento).toMatchObject({
      schemaVersion: 1,
      incidentId: id,
      incidentVersion: 12,
      actor,
      reason: { text: 'Riesgo vial', truncated: false },
      ...cambio,
    });
    expect(evento.eventId).toMatch(/^[a-f0-9-]{14}4[a-f0-9-]{21}$/);
    expect(evento.correlationId).not.toBe(evento.eventId);
    expect(new Date(evento.occurredAt).toISOString()).toBe(evento.occurredAt);
    expect(p.guardar).toHaveBeenCalledWith({
      data: {
        id: evento.eventId,
        incidenciaId: id,
        versionIncidencia: 12n,
        evento,
        fechaCreacion: new Date(evento.occurredAt),
      },
    });
    expect(Object.keys(evento).sort()).toEqual(
      [
        'schemaVersion',
        'eventId',
        'incidentId',
        'incidentVersion',
        'action',
        'actor',
        'occurredAt',
        'correlationId',
        'reason',
        'changes',
      ].sort(),
    );
  });

  it('recorta por puntos de código sin separar caracteres suplementarios', async () => {
    const p = preparar();
    const texto = '\u{10400}'.repeat(1001);
    const evento = await p.servicio.registrar(p.tx, id, actor, cambio, texto);
    expect(evento.reason).toEqual({
      text: '\u{10400}'.repeat(1000),
      truncated: true,
    });
    expect(Array.from(texto)).toHaveLength(1001);
  });

  it.each([0n, 9007199254740992n])(
    'no persiste una versión fuera del entero seguro: %s',
    async (version) => {
      const p = preparar(version);
      await expect(
        p.servicio.registrar(p.tx, id, actor, cambio, 'Motivo'),
      ).rejects.toThrow('Versión');
      expect(p.guardar).not.toHaveBeenCalled();
    },
  );

  it('admite el último entero seguro y el actor automático explícito', async () => {
    const p = preparar(9007199254740991n);
    const evento = await p.servicio.registrar(
      p.tx,
      id,
      { type: 'service', id: 'backend.priority' },
      cambio,
      'Automática',
    );
    expect(evento.incidentVersion).toBe(Number.MAX_SAFE_INTEGER);
    expect(evento.actor).toEqual({ type: 'service', id: 'backend.priority' });
  });

  it('propaga el fallo SQL para que el llamante revierta su transacción', async () => {
    const p = preparar();
    const fallo = new Error('Fallo de outbox');
    p.guardar.mockRejectedValue(fallo);
    await expect(
      p.servicio.registrar(p.tx, id, actor, cambio, 'Motivo'),
    ).rejects.toBe(fallo);
  });

  it('no acepta motivo vacío ni actor ciudadano para cambiar prioridad', async () => {
    const p = preparar();
    await expect(
      p.servicio.registrar(p.tx, id, actor, cambio, '  '),
    ).rejects.toThrow('motivo');
    await expect(
      p.servicio.registrar(
        p.tx,
        id,
        { type: 'user', id, role: 'civic' },
        cambio,
        'Motivo',
      ),
    ).rejects.toThrow('Actor');
    expect(p.guardar).not.toHaveBeenCalled();
  });
});
