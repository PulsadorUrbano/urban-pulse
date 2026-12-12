import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../persistencia/prisma.service.js';

@Controller('health')
export class PreparacionController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('ready')
  async consultar(): Promise<{ status: 'ok' }> {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.prisma.comprobarDisponibilidad(),
        new Promise<never>((_, rechazar) => {
          temporizador = setTimeout(() => rechazar(new Error('Tiempo agotado')), 2000);
        }),
      ]);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException('La base de auditoría no está preparada.');
    } finally {
      clearTimeout(temporizador);
    }
  }
}
