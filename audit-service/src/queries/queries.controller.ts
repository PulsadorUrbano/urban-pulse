import {
  Controller,
  Get,
  Header,
  Param,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { InternalAccessGuard } from './internal-access.guard.js';
import { AuditErrorsFilter, type QueryRequest } from './errors.js';
import { QueriesService } from './queries.service.js';
import { parseListQuery, detail, statistics } from './validation.js';
@Controller('internal/audit')
@UseGuards(InternalAccessGuard)
@UseFilters(AuditErrorsFilter)
export class QueriesController {
  constructor(private readonly queries: QueriesService) {}
  @Get('events')
  @Header('Cache-Control', 'no-store')
  list(@Req() req: QueryRequest) {
    return this.queries.list(parseListQuery(req.originalUrl));
  }
  @Get('events/:eventId')
  @Header('Cache-Control', 'no-store')
  detail(@Param('eventId') eventId: string, @Req() req: QueryRequest) {
    return this.queries.detail(detail(req.originalUrl, eventId));
  }
  @Get('statistics')
  @Header('Cache-Control', 'no-store')
  statistics(@Req() req: QueryRequest) {
    return this.queries.statistics(statistics(req.originalUrl));
  }
}
