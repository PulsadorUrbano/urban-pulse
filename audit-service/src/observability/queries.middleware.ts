import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ObservabilityService } from './observability.service.js';

interface Request extends IncomingMessage {
  originalUrl?: string;
  correlationId?: string;
}

@Injectable()
export class QueriesMiddleware {
  constructor(
    @Inject(ObservabilityService)
    private readonly observability: ObservabilityService,
  ) {}
  use(request: Request, response: ServerResponse, next: () => void): void {
    const route = (request.originalUrl ?? request.url ?? '')
      .split('?')[0]!
      .replace(/\/$/, '')
      .toLowerCase();
    const prefix = '/internal/audit/';
    const kind =
      route === prefix + 'events'
        ? 'listado'
        : route === prefix + 'statistics'
          ? 'estadisticas'
          : /^\/internal\/audit\/events\/[^/]+\/?$/.test(route)
            ? 'detalle'
            : undefined;
    if (request.method !== 'GET' || !kind) {
      next();
      return;
    }
    request.correlationId ??= randomUUID();
    const startTime = performance.now();
    const finish = () => {
      response.off('finish', finish);
      response.off('close', finish);
      this.observability.query(
        kind,
        response.writableFinished ? String(response.statusCode) : 'abortada',
        (performance.now() - startTime) / 1000,
        request.correlationId!,
      );
    };
    response.once('finish', finish);
    response.once('close', finish);
    next();
  }
}
