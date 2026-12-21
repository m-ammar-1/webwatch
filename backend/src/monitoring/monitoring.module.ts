import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import { SystemHeartbeat } from './entities/system-heartbeat.entity';
import { SsrfModule } from './ssrf.module';
import { TargetsModule } from '../targets/targets.module';
import { ChecksModule } from '../checks/checks.module';
import { IncidentsModule } from '../incidents/incidents.module';
import { MonitoringService } from './monitoring.service';
import { MonitoringController } from './monitoring.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([MonitoredTarget, SystemHeartbeat]),
    SsrfModule,
    TargetsModule,
    ChecksModule,
    IncidentsModule,
  ],
  controllers: [MonitoringController],
  providers: [MonitoringService],
  exports: [MonitoringService],
})
export class MonitoringModule {}
