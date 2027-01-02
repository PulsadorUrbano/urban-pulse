import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DestinatariosService } from '../../../src/notificaciones/services/destinatarios.service.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';

const ciudadano = {
  id: 'ciudadano',
  email: 'ciudadano@example.com',
  isActive: true,
};
const MOVIL = 'ExponentPushToken[movil]';
const tecnico = { id: 'tecnico', email: 'tecnico@example.com', isActive: true };

describe('Destinatarios de notificaciones', () => {
  const findUnique = vi.fn();
  const findMany = vi.fn();
  const servicio = new DestinatariosService({
    incident: { findUnique },
    user: { findMany },
  } as unknown as PrismaService);

  function incidencia(cambios: object = {}) {
    findUnique.mockResolvedValue({
      title: 'Farola rota',
      status: 'resolved',
      civic: { user: ciudadano, dispositivosPush: [{ token: MOVIL }] },
      technician: { user: tecnico },
      ...cambios,
    });
  }

  beforeEach(() => {
    findUnique.mockReset();
    findMany.mockReset();
    incidencia();
  });

  it('avisa del alta al personal municipal activo', async () => {
    findMany.mockResolvedValue([tecnico]);
    await expect(
      servicio.consultar('incidencia', { notice: 'created' }),
    ).resolves.toEqual({
      title: 'Farola rota',
      recipients: [
        { userId: 'tecnico', email: 'tecnico@example.com', pushTokens: [] },
      ],
    });
    expect(findMany.mock.calls[0][0].where).toEqual({
      role: {
        in: ['admin', 'administrative', 'department', 'team', 'technician'],
      },
      isActive: true,
    });
  });

  it('no repite al técnico el aviso de asignación por cada hija', async () => {
    const consulta = { notice: 'assigned', technicianId: 'tecnico' } as const;
    await expect(
      servicio.consultar('incidencia', consulta),
    ).resolves.toMatchObject({ recipients: [{ userId: 'tecnico' }] });
    incidencia({ principalId: 'principal' });
    await expect(
      servicio.consultar('incidencia', consulta),
    ).resolves.toMatchObject({ recipients: [] });
    await expect(
      servicio.consultar('incidencia', { notice: 'resolved' }),
    ).resolves.toMatchObject({ recipients: [{ userId: 'ciudadano' }] });
  });

  it('avisa de la resolución solo a quien creó la incidencia', async () => {
    await expect(
      servicio.consultar('incidencia', { notice: 'resolved' }),
    ).resolves.toEqual({
      title: 'Farola rota',
      recipients: [
        {
          userId: 'ciudadano',
          email: 'ciudadano@example.com',
          pushTokens: [MOVIL],
        },
      ],
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each([
    ['ninguno', []],
    ['varios', [MOVIL, 'ExponentPushToken[otro]']],
  ])('devuelve los móviles del ciudadano: %s', async (_, tokens) => {
    incidencia({
      civic: {
        user: ciudadano,
        dispositivosPush: tokens.map((token) => ({ token })),
      },
    });
    const { recipients } = await servicio.consultar('incidencia', {
      notice: 'resolved',
    });
    expect(recipients[0].pushTokens).toEqual(tokens);
  });

  it.each([
    ['closed', ['ciudadano']],
    ['reopened', []],
    ['assigned', []],
  ])(
    'con la incidencia ya en %s, avisa de la resolución a %j',
    async (status, esperados) => {
      incidencia({ status });
      const { recipients } = await servicio.consultar('incidencia', {
        notice: 'resolved',
      });
      expect(recipients.map(({ userId }) => userId)).toEqual(esperados);
    },
  );

  it('avisa de la asignación al técnico vigente', async () => {
    const { recipients } = await servicio.consultar('incidencia', {
      notice: 'assigned',
      technicianId: 'tecnico',
    });
    expect(recipients).toEqual([
      { userId: 'tecnico', email: 'tecnico@example.com', pushTokens: [] },
    ]);
  });

  it.each([
    ['se ha reasignado', { technician: { user: { ...tecnico, id: 'otro' } } }],
    ['ya no hay técnico', { technician: null }],
    [
      'su cuenta está inactiva',
      { technician: { user: { ...tecnico, isActive: false } } },
    ],
  ])('no avisa al técnico si %s', async (_, cambios) => {
    incidencia(cambios);
    await expect(
      servicio.consultar('incidencia', {
        notice: 'assigned',
        technicianId: 'tecnico',
      }),
    ).resolves.toEqual({ title: 'Farola rota', recipients: [] });
  });

  it('no avisa a un ciudadano con la cuenta inactiva', async () => {
    incidencia({
      civic: {
        user: { ...ciudadano, isActive: false },
        dispositivosPush: [{ token: MOVIL }],
      },
    });
    const { recipients } = await servicio.consultar('incidencia', {
      notice: 'resolved',
    });
    expect(recipients).toEqual([]);
  });

  it('responde 404 si la incidencia no existe', async () => {
    findUnique.mockResolvedValue(null);
    await expect(
      servicio.consultar('incidencia', { notice: 'created' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(findMany).not.toHaveBeenCalled();
  });
});
