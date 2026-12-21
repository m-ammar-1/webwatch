import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoredTarget } from './entities/monitored-target.entity';
import { MonitoringCheck } from '../checks/entities/monitoring-check.entity';
import { Incident } from '../incidents/entities/incident.entity';
import { SsrfModule } from '../monitoring/ssrf.module';
import { TargetsService } from './targets.service';
import { TargetsController } from './targets.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoredTarget, MonitoringCheck, Incident]),
    SsrfModule,
  ],
  controllers: [TargetsController],
  providers: [TargetsService],
  exports: [TargetsService],
})
export class TargetsModule {}
