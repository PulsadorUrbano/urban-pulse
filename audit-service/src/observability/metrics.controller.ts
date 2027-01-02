import { Controller, Get, Header, Inject, Req, Res } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ObservabilityService } from './observability.service.js';

@Controller('internal/metrics')
export class MetricsController {
  constructor(
    @Inject(ObservabilityService)
    private readonly observability: ObservabilityService,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  async getStatus(
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
  ): Promise<void> {
    response.setHeader('Cache-Control', 'no-store');
    const headers = request.rawHeaders.filter(
      (_, index) =>
        index % 2 === 0 &&
        request.rawHeaders[index]!.toLowerCase() === 'authorization',
    );
    const received = Buffer.from(request.headers.authorization ?? '');
    const expected = Buffer.from('Bearer ' + this.observability.config.token);
    if (
      headers.length !== 1 ||
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      response.statusCode = 401;
      response.end();
      return;
    }
    try {
      const body = await this.observability.registry.metrics();
      response.setHeader(
        'Content-Type',
        this.observability.registry.contentType,
      );
      response.end(body);
    } catch {
      response.statusCode = 503;
      response.end();
    }
  }
}
