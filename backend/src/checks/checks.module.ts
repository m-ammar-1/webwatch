import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MonitoringCheck } from './entities/monitoring-check.entity';
import { TargetsModule } from '../targets/targets.module';
import { ChecksService } from './checks.service';
import { ChecksController } from './checks.controller';

@Module({
  imports: [TypeOrmModule.forFeature([MonitoringCheck]), TargetsModule],
  controllers: [ChecksController],
  providers: [ChecksService],
  exports: [ChecksService],
})
export class ChecksModule {}
