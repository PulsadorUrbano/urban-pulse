import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { QueryConfig } from './config.js';
import { correlation, type QueryRequest } from './errors.js';
export const QUERY_CONFIG = Symbol('configuracionConsultas');
@Injectable()
export class InternalAccessGuard implements CanActivate {
  private readonly fingerprint: Buffer;
  constructor(@Inject(QUERY_CONFIG) config: QueryConfig) {
    this.fingerprint = createHash('sha256')
      .update('Bearer ' + config.token)
      .digest();
  }
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<QueryRequest>();
    const values = req.rawHeaders
      .filter((_, index) => index % 2 === 0)
      .filter((nameValue) => nameValue.toLowerCase() === 'authorization');
    const header = req.headers.authorization;
    if (
      values.length !== 1 ||
      typeof header !== 'string' ||
      !/^Bearer [A-Za-z0-9_-]{43}$/.test(header) ||
      !timingSafeEqual(
        this.fingerprint,
        createHash('sha256').update(header).digest(),
      )
    )
      throw new UnauthorizedException();
    const internalCorrelation = req.headers['x-correlation-id'];
    if (
      typeof internalCorrelation === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        internalCorrelation,
      )
    )
      req.correlationId = internalCorrelation;
    correlation(req);
    return true;
  }
}
