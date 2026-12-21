import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SafeUser } from '../users/users.service';
import { AnalyticsPeriod, ChecksService } from './checks.service';
import { QueryChecksDto } from './dto/query-checks.dto';

@Controller('targets/:id')
@UseGuards(JwtAuthGuard)
export class ChecksController {
  constructor(private readonly checksService: ChecksService) {}

  @Get('checks')
  getChecks(
    @Param('id', ParseUUIDPipe) targetId: string,
    @CurrentUser() user: SafeUser,
    @Query() query: QueryChecksDto,
  ) {
    return this.checksService.getPaginatedHistory(targetId, user.id, query);
  }

  @Get('uptime')
  getUptime(
    @Param('id', ParseUUIDPipe) targetId: string,
    @CurrentUser() user: SafeUser,
    @Query('period') period?: AnalyticsPeriod,
  ) {
    return this.checksService.getUptimeForOwnedTarget(targetId, user.id, period);
  }

  @Get('response-times')
  getResponseTimes(
    @Param('id', ParseUUIDPipe) targetId: string,
    @CurrentUser() user: SafeUser,
    @Query('period') period?: AnalyticsPeriod,
  ) {
    return this.checksService.getResponseTimesForOwnedTarget(
      targetId,
      user.id,
      period,
    );
  }
}
