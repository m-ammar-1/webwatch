import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import { MonitoringCheck } from '../checks/entities/monitoring-check.entity';
import { Incident } from '../incidents/entities/incident.entity';
import { SystemHeartbeat } from '../monitoring/entities/system-heartbeat.entity';
import { UsersModule } from '../users/users.module';
import { EmailModule } from '../email/email.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      MonitoredTarget,
      MonitoringCheck,
      Incident,
      SystemHeartbeat,
    ]),
    UsersModule,
    EmailModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
