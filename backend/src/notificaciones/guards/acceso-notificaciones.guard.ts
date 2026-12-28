import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { TOKEN_NOTIFICACIONES } from '../configuracion.js';

function huella(valor: string): Buffer {
  return createHash('sha256').update(valor).digest();
}

@Injectable()
export class AccesoNotificacionesGuard implements CanActivate {
  constructor(
    @Inject(TOKEN_NOTIFICACIONES) private readonly token: string | null,
  ) {}

  canActivate(contexto: ExecutionContext): boolean {
    const { authorization } = contexto
      .switchToHttp()
      .getRequest<Request>().headers;
    // Las huellas igualan la longitud y permiten comparar en tiempo constante.
    if (
      this.token === null ||
      !authorization ||
      !timingSafeEqual(huella(authorization), huella(`Bearer ${this.token}`))
    ) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
