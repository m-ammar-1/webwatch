import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import { MonitoringCheck } from '../checks/entities/monitoring-check.entity';
import { Incident } from '../incidents/entities/incident.entity';
import { ChecksModule } from '../checks/checks.module';
import { PublicStatusService } from './public-status.service';
import { PublicStatusController } from './public-status.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoredTarget, MonitoringCheck, Incident]),
    ChecksModule,
  ],
  controllers: [PublicStatusController],
  providers: [PublicStatusService],
})
export class PublicStatusModule {}
