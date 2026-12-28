import {
  Injectable,
  ForbiddenException,
  UnauthorizedException,
  ServiceUnavailableException,
  type CanActivate,
  type ExecutionContext,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { TokenPayloadVerificado } from '../auth/token-payload.js';
import { correlacion, type PeticionConsulta } from './errores.js';

/** Pool dedicado: no altera tiempos ni disponibilidad de escrituras de negocio. */
@Injectable()
export class IdentidadAuditoriaService implements OnModuleDestroy {
  private readonly prisma: PrismaClient;
  constructor(config: ConfigService) {
    this.prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: config.getOrThrow<string>('DATABASE_URL'),
        max: 2,
        connectionTimeoutMillis: 1000,
        query_timeout: 1000,
        statement_timeout: 1000,
      }),
    });
  }
  async consultar(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, role: true, isActive: true },
    });
  }
  async onModuleDestroy() {
    await this.prisma.$disconnect();
  }
}
@Injectable()
export class AccesoAuditoriaGuard implements CanActivate {
  constructor(private readonly identidad: IdentidadAuditoriaService) {}
  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const peticion = contexto
      .switchToHttp()
      .getRequest<PeticionConsulta & { user?: TokenPayloadVerificado }>();
    correlacion(peticion);
    if (!peticion.user) throw new UnauthorizedException();
    let usuario;
    try {
      usuario = await this.identidad.consultar(
        peticion.user.userId.toLowerCase(),
      );
    } catch {
      throw new ServiceUnavailableException();
    }
    if (!usuario?.isActive) throw new UnauthorizedException();
    if (usuario.role !== 'admin' && usuario.role !== 'auditor')
      throw new ForbiddenException();
    return true;
  }
}
