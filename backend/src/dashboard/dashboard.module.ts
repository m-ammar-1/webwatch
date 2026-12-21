import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoringCheck } from '../checks/entities/monitoring-check.entity';
import { Incident } from '../incidents/entities/incident.entity';
import { TargetsModule } from '../targets/targets.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoringCheck, Incident]),
    TargetsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
