import {
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SafeUser } from '../users/users.service';
import { MonitoringService } from './monitoring.service';

@Controller('targets/:id')
@UseGuards(JwtAuthGuard)
export class MonitoringController {
  constructor(private readonly monitoringService: MonitoringService) {}

  @Post('check')
  @HttpCode(HttpStatus.OK)
  checkNow(
    @Param('id', ParseUUIDPipe) targetId: string,
    @CurrentUser() user: SafeUser,
  ) {
    return this.monitoringService.checkTargetNow(targetId, user.id);
  }
}
