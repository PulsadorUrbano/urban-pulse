import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class SaludController {
  @Get()
  consultar(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
