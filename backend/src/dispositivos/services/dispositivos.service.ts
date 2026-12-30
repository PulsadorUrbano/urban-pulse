import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

@Injectable()
export class DispositivosService {
  constructor(private readonly prisma: PrismaService) {}

  /** Guarda el móvil o lo reasigna si otra persona inicia sesión en él. */
  async registrar(ciudadanoId: string, token: string): Promise<void> {
    await this.prisma.dispositivoPush.upsert({
      where: { token },
      create: { token, ciudadanoId },
      update: { ciudadanoId, fechaRegistro: new Date() },
    });
  }

  /** Elimina el móvil solo si pertenece al ciudadano; si no, no hace nada. */
  async eliminar(ciudadanoId: string, token: string): Promise<void> {
    await this.prisma.dispositivoPush.deleteMany({
      where: { token, ciudadanoId },
    });
  }

  /** Elimina un móvil que Expo ya no reconoce, sea de quien sea. */
  async eliminarInvalido(token: string): Promise<void> {
    await this.prisma.dispositivoPush.deleteMany({ where: { token } });
  }
}
