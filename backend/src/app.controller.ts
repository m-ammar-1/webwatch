import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  getHealth() {
    return {
      status: 'ok',
      service: 'WebWatch API',
      timestamp: new Date().toISOString(),
    };
  }
}
