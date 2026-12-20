import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { ConfiguracionConsultas } from './configuracion.js';
import { correlacion, type PeticionConsulta } from './errores.js';
export const CONFIGURACION_CONSULTAS = Symbol('configuracionConsultas');
@Injectable()
export class AccesoInternoGuard implements CanActivate {
  private readonly huella: Buffer;
  constructor(@Inject(CONFIGURACION_CONSULTAS) config: ConfiguracionConsultas) {
    this.huella = createHash('sha256')
      .update('Bearer ' + config.token)
      .digest();
  }
  canActivate(contexto: ExecutionContext): boolean {
    const req = contexto.switchToHttp().getRequest<PeticionConsulta>();
    const valores = req.rawHeaders
      .filter((_, indice) => indice % 2 === 0)
      .filter((nombre) => nombre.toLowerCase() === 'authorization');
    const cabecera = req.headers.authorization;
    if (
      valores.length !== 1 ||
      typeof cabecera !== 'string' ||
      !/^Bearer [A-Za-z0-9_-]{43}$/.test(cabecera) ||
      !timingSafeEqual(
        this.huella,
        createHash('sha256').update(cabecera).digest(),
      )
    )
      throw new UnauthorizedException();
    const correlacionInterna = req.headers['x-correlation-id'];
    if (
      typeof correlacionInterna === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        correlacionInterna,
      )
    )
      req.correlationId = correlacionInterna;
    correlacion(req);
    return true;
  }
}
