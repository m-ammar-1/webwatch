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
import { IncidentsService } from './incidents.service';
import { QueryIncidentsDto } from './dto/query-incidents.dto';

@Controller()
@UseGuards(JwtAuthGuard)
export class IncidentsController {
  constructor(private readonly incidentsService: IncidentsService) {}

  @Get('incidents')
  findAll(
    @CurrentUser() user: SafeUser,
    @Query() query: QueryIncidentsDto,
  ) {
    return this.incidentsService.findAllForUser(user.id, query);
  }

  @Get('targets/:id/incidents')
  findByTarget(
    @Param('id', ParseUUIDPipe) targetId: string,
    @CurrentUser() user: SafeUser,
    @Query() query: QueryIncidentsDto,
  ) {
    return this.incidentsService.findByTarget(targetId, user.id, query);
  }
}
