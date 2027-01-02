import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DestinatariosController } from '../../../src/notificaciones/controllers/destinatarios.controller.js';
import { NotificacionesModule } from '../../../src/notificaciones/notificaciones.module.js';
import { PrismaService } from '../../../src/prisma/prisma.service.js';

const findUnique = vi.fn();

@Global()
@Module({
  providers: [
    { provide: PrismaService, useValue: { incident: { findUnique } } },
  ],
  exports: [PrismaService],
})
class PrismaPruebaModule {}

function compilar() {
  return Test.createTestingModule({
    imports: [
      PrismaPruebaModule,
      // En la aplicación lo aporta AuthModule de forma global.
      JwtModule.register({ global: true, secret: 'secreto-de-prueba' }),
      NotificacionesModule,
    ],
  }).compile();
}

describe('Módulo de notificaciones', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('resuelve sus dependencias y consulta los destinatarios', async () => {
    vi.stubEnv('NOTIFICATIONS_INTERNAL_TOKEN', '');
    findUnique.mockResolvedValue({
      title: 'Farola rota',
      status: 'resolved',
      civic: {
        user: { id: 'ciudadano', email: 'a@example.com', isActive: true },
        dispositivosPush: [{ token: 'ExponentPushToken[movil]' }],
      },
      technician: null,
    });
    const modulo = await compilar();
    await expect(
      modulo
        .get(DestinatariosController)
        .consultar('incidencia', { notice: 'resolved' }),
    ).resolves.toEqual({
      title: 'Farola rota',
      recipients: [
        {
          userId: 'ciudadano',
          email: 'a@example.com',
          pushTokens: ['ExponentPushToken[movil]'],
        },
      ],
    });
    await modulo.close();
  });

  it('impide el arranque con un token inválido', async () => {
    vi.stubEnv('NOTIFICATIONS_INTERNAL_TOKEN', 'secreto-corto');
    await expect(compilar()).rejects.toThrow('NOTIFICATIONS_INTERNAL_TOKEN');
  });
});
