import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SystemHeartbeat } from '../monitoring/entities/system-heartbeat.entity';
import { EmailService } from './email.service';

@Module({
  imports: [TypeOrmModule.forFeature([SystemHeartbeat])],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}
