import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { UsersModule } from './users/users.module';
import { EmailModule } from './email/email.module';
import { AuthModule } from './auth/auth.module';
import { TargetsModule } from './targets/targets.module';
import { ChecksModule } from './checks/checks.module';
import { IncidentsModule } from './incidents/incidents.module';
import { MonitoringModule } from './monitoring/monitoring.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { PublicStatusModule } from './public-status/public-status.module';
import { AdminModule } from './admin/admin.module';
import { User } from './users/entities/user.entity';
import { MonitoredTarget } from './targets/entities/monitored-target.entity';
import { MonitoringCheck } from './checks/entities/monitoring-check.entity';
import { Incident } from './incidents/entities/incident.entity';
import { SystemHeartbeat } from './monitoring/entities/system-heartbeat.entity';

@Module({
  imports: [
    // Loads backend/.env globally into ConfigService
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // Rate-limiting storage used by @UseGuards(ThrottlerGuard) on auth & OTP endpoints
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 30,
      },
    ]),

    // Connects NestJS to PostgreSQL via TypeORM (supports DATABASE_URL + SSL for Neon/Render and local DB_* vars)
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const databaseUrl = configService.get<string>('DATABASE_URL')?.trim();
        const dbSsl = configService.get<string>('DB_SSL') === 'true';
        const isProd = configService.get<string>('NODE_ENV') === 'production';
        const useSsl =
          dbSsl ||
          Boolean(databaseUrl && databaseUrl.includes('sslmode=require')) ||
          (Boolean(databaseUrl) && isProd);

        return {
          type: 'postgres' as const,
          ...(databaseUrl
            ? { url: databaseUrl }
            : {
                host: configService.get<string>('DB_HOST', '127.0.0.1'),
                port: parseInt(
                  configService.get<string>('DB_PORT', '5432'),
                  10,
                ),
                username: configService.get<string>('DB_USERNAME', 'postgres'),
                password: configService.get<string>('DB_PASSWORD', ''),
                database: configService.get<string>('DB_NAME', 'webwatch'),
              }),
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
          entities: [
            User,
            MonitoredTarget,
            MonitoringCheck,
            Incident,
            SystemHeartbeat,
          ],
          synchronize: false,
        };
      },
    }),

    // Enables NestJS Scheduler for automated 5-minute monitoring (Phase 3)
    ScheduleModule.forRoot(),

    UsersModule,
    EmailModule,
    AuthModule,
    TargetsModule,
    ChecksModule,
    IncidentsModule,
    MonitoringModule,
    DashboardModule,
    PublicStatusModule,
    AdminModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
