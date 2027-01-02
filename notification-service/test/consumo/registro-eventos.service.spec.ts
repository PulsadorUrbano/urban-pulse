import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  RegistroEventosService,
  type AvisoNuevo,
} from '../../src/consumo/registro-eventos.service.js';
import type { PrismaService } from '../../src/persistencia/prisma.service.js';

const EVENTO = {
  eventId: '11111111-1111-4111-8111-111111111111',
  incidentId: '22222222-2222-4222-8222-222222222222',
};
const AVISO: AvisoNuevo = {
  type: 'resuelta',
  userId: '33333333-3333-4333-8333-333333333333',
  channel: 'correo',
};

function preparar(insertados = 1) {
  const eventoProcesado = {
    findUnique: vi.fn().mockResolvedValue(null),
    createMany: vi.fn().mockResolvedValue({ count: insertados }),
  };
  const aviso = { createMany: vi.fn().mockResolvedValue({ count: 1 }) };
  const $transaction = vi.fn((operacion: (cliente: unknown) => Promise<boolean>) =>
    operacion({ eventoProcesado, aviso }),
  );
  const prisma = { eventoProcesado, $transaction } as unknown as PrismaService;
  return { registro: new RegistroEventosService(prisma), eventoProcesado, aviso, $transaction };
}

describe('Registro de eventos', () => {
  it('guarda el evento y sus avisos en una transacción', async () => {
    const { registro, eventoProcesado, aviso, $transaction } = preparar();
    await expect(registro.registrar(EVENTO, [AVISO])).resolves.toBe(true);
    expect($transaction).toHaveBeenCalledOnce();
    expect(eventoProcesado.createMany).toHaveBeenCalledWith({
      data: [{ eventId: EVENTO.eventId }],
      skipDuplicates: true,
    });
    expect(aviso.createMany).toHaveBeenCalledWith({ data: [{ ...EVENTO, ...AVISO }] });
  });

  it('no crea avisos si el evento está repetido', async () => {
    const { registro, aviso } = preparar(0);
    await expect(registro.registrar(EVENTO, [AVISO])).resolves.toBe(false);
    expect(aviso.createMany).not.toHaveBeenCalled();
  });

  it('propaga un fallo al guardar los avisos', async () => {
    const { registro, aviso } = preparar();
    aviso.createMany.mockRejectedValue(new Error('Fallo de la base'));
    await expect(registro.registrar(EVENTO, [AVISO])).rejects.toThrow('Fallo de la base');
  });

  it('indica si un evento ya está registrado', async () => {
    const { registro, eventoProcesado } = preparar();
    await expect(registro.estaRegistrado(EVENTO.eventId)).resolves.toBe(false);
    eventoProcesado.findUnique.mockResolvedValue({ eventId: EVENTO.eventId });
    await expect(registro.estaRegistrado(EVENTO.eventId)).resolves.toBe(true);
  });
});
