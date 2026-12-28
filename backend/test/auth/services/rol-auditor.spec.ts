import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { hash } from 'bcryptjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../src/auth/auth.service.js';
import { AccesoIncidenciasGuard } from '../../../src/incidents/guards/acceso-incidencias.guard.js';
import { OutboxAuditoriaService } from '../../../src/auditoria/services/outbox-auditoria.service.js';
import type { PrismaService } from '../../../src/prisma/prisma.service.js';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
describe('Rol lector auditor', () => {
  it('inicia sesión y devuelve rol actual en me sin perfil ciudadano', async () => {
    const usuario = {
      id,
      username: 'auditor',
      email: 'lector@example.com',
      role: 'auditor',
      isActive: true,
      citizen: null,
      password: await hash('clave-prueba', 4),
    };
    const prisma = {
      user: {
        findFirst: vi.fn().mockResolvedValue(usuario),
        findUnique: vi.fn().mockResolvedValue(usuario),
      },
    };
    const jwt = new JwtService({
      secret: 'secreto-prueba',
      signOptions: { expiresIn: '1h' },
    });
    const servicio = new AuthService(prisma as unknown as PrismaService, jwt);
    const token = await servicio.login('auditor', 'clave-prueba');
    expect(await jwt.verifyAsync(token)).toMatchObject({
      role: 'auditor',
      sub: id,
    });
    expect(
      await servicio.obtenerUsuarioActual({
        sub: id,
        userId: id,
        username: 'anterior',
        role: 'admin',
      }),
    ).toMatchObject({ role: 'auditor', phone: null });
  });

  it('no admite auditor como productor histórico v1', () => {
    expect(() =>
      new OutboxAuditoriaService().actorUsuario({
        id,
        role: 'auditor',
        ciudadanoId: null,
        departamentoId: null,
        equipoId: null,
        esTecnico: false,
      }),
    ).toThrow('Identidad');
  });

  it('deniega auditor en permisos administrativos existentes incluso con token admin antiguo', async () => {
    const prisma = {
      user: {
        findUnique: vi
          .fn()
          .mockResolvedValue({
            id,
            role: 'auditor',
            isActive: true,
            citizen: null,
            teamMemberships: [],
          }),
      },
    };
    const handler = () => undefined;
    Reflect.defineMetadata(
      'rolesIncidencias',
      ['admin', 'administrative'],
      handler,
    );
    Reflect.defineMetadata('autenticacionReal', true, handler);
    const context = {
      getHandler: () => handler,
      getClass: () => Object,
      switchToHttp: () => ({
        getRequest: () => ({ user: { userId: id, role: 'admin' } }),
      }),
    } as unknown as ExecutionContext;
    await expect(
      new AccesoIncidenciasGuard(
        prisma as unknown as PrismaService,
        new Reflector(),
      ).canActivate(context),
    ).rejects.toThrow('permiso');
  });
});
