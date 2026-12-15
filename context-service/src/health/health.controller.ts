import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { HealthService, type HealthCheckResponse } from './health.service.js';

@ApiTags('Salud')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Estado del microservicio y conectividad con context-db',
  })
  @ApiResponse({
    status: 200,
    description: 'Servicio operativo y base de datos accesible.',
  })
  @ApiResponse({
    status: 503,
    description: 'La base de datos context-db no responde.',
  })
  async getHealth(): Promise<HealthCheckResponse> {
    return this.healthService.check();
  }
}
