import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../persistencia/prisma.service.js';

@Controller('health')
export class SaludController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Indica que el proceso responde, aunque la base no esté disponible.
  @Get()
  consultar(): { status: 'ok' } {
    return { status: 'ok' };
  }

  // Indica que el servicio puede trabajar: necesita su base de datos.
  @Get('ready')
  async consultarPreparacion(): Promise<{ status: 'ok' }> {
    try {
      await this.prisma.comprobarDisponibilidad();
    } catch {
      throw new ServiceUnavailableException('La base de notificaciones no está preparada.');
    }
    return { status: 'ok' };
  }
}
