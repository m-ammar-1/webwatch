import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { IncidentStatus } from '../entities/incident.entity';

export class QueryIncidentsDto {
  @IsOptional()
  @IsEnum(IncidentStatus, {
    message: 'status must be either ONGOING or RESOLVED',
  })
  status?: IncidentStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}
