import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../persistence/prisma.service.js';

@Controller('health')
export class ReadinessController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('ready')
  async getStatus(): Promise<{ status: 'ok' }> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.prisma.checkAvailability(),
        new Promise<never>((_, rejectValue) => {
          timer = setTimeout(
            () => rejectValue(new Error('Tiempo agotado')),
            2000,
          );
        }),
      ]);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException(
        'La base de auditoría no está preparada.',
      );
    } finally {
      clearTimeout(timer);
    }
  }
}
