import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { SchedulerRegistry } from '@nestjs/schedule';
import { DataSource, Repository } from 'typeorm';
import { User, UserRole } from '../users/entities/user.entity';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import {
  CheckStatus,
  MonitoringCheck,
} from '../checks/entities/monitoring-check.entity';
import { Incident, IncidentStatus } from '../incidents/entities/incident.entity';
import { SystemHeartbeat } from '../monitoring/entities/system-heartbeat.entity';
import { SCHEDULER_HEARTBEAT_KEY } from '../monitoring/monitoring.service';
import { EmailService } from '../email/email.service';
import { SafeUser, UsersService } from '../users/users.service';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(MonitoredTarget)
    private readonly targetsRepository: Repository<MonitoredTarget>,
    @InjectRepository(MonitoringCheck)
    private readonly checksRepository: Repository<MonitoringCheck>,
    @InjectRepository(Incident)
    private readonly incidentsRepository: Repository<Incident>,
    @InjectRepository(SystemHeartbeat)
    private readonly heartbeatRepository: Repository<SystemHeartbeat>,
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
    private readonly dataSource: DataSource,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  /**
   * Returns real platform-wide statistics directly from PostgreSQL.
   */
  async getOverview() {
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      verifiedUsers,
      activeUsers,
      adminUsers,
      totalTargets,
      activeTargets,
      ongoingIncidents,
      resolvedIncidents,
      checksLast24h,
    ] = await Promise.all([
      this.usersRepository.count(),
      this.usersRepository.count({ where: { emailVerified: true } }),
      this.usersRepository.count({ where: { isActive: true } }),
      this.usersRepository.count({ where: { role: UserRole.ADMIN } }),
      this.targetsRepository.count(),
      this.targetsRepository.count({ where: { isActive: true } }),
      this.incidentsRepository.count({
        where: { status: IncidentStatus.ONGOING },
      }),
      this.incidentsRepository.count({
        where: { status: IncidentStatus.RESOLVED },
      }),
      this.checksRepository
        .createQueryBuilder('check')
        .where('check.checkedAt >= :since24h', { since24h })
        .getCount(),
    ]);

    return {
      totalUsers,
      verifiedUsers,
      activeUsers,
      adminUsers,
      totalTargets,
      activeTargets,
      pausedTargets: totalTargets - activeTargets,
      ongoingIncidents,
      resolvedIncidents,
      checksLast24h,
    };
  }

  /**
   * Lists registered users with search, filtering, pagination, and target counts.
   * Password hashes and OTP secrets are never selected or returned.
   */
  async listUsers(params: {
    search?: string;
    role?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(params.limit) || 20));
    const search = (params.search || '').trim();
    const role = (params.role || '').trim().toUpperCase();
    const status = (params.status || '').trim().toLowerCase();

    const qb = this.usersRepository
      .createQueryBuilder('user')
      .select([
        'user.id',
        'user.name',
        'user.email',
        'user.role',
        'user.isActive',
        'user.emailVerified',
        'user.createdAt',
        'user.updatedAt',
      ])
      .orderBy('user.createdAt', 'DESC');

    if (search) {
      qb.andWhere('(user.name ILIKE :q OR user.email ILIKE :q)', {
        q: `%${search}%`,
      });
    }

    if (role === UserRole.ADMIN || role === UserRole.USER) {
      qb.andWhere('user.role = :role', { role });
    }

    if (status === 'active') {
      qb.andWhere('user.isActive = true');
    } else if (status === 'inactive') {
      qb.andWhere('user.isActive = false');
    } else if (status === 'verified') {
      qb.andWhere('user.emailVerified = true');
    } else if (status === 'unverified') {
      qb.andWhere('user.emailVerified = false');
    }

    const total = await qb.getCount();
    const users = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const userIds = users.map((u) => u.id);
    const targetCountMap = new Map<string, number>();

    if (userIds.length > 0) {
      const counts = await this.targetsRepository
        .createQueryBuilder('target')
        .select('target.userId', 'userId')
        .addSelect('COUNT(target.id)::int', 'count')
        .where('target.userId IN (:...userIds)', { userIds })
        .groupBy('target.userId')
        .getRawMany<{ userId: string; count: number }>();

      for (const row of counts) {
        targetCountMap.set(row.userId, Number(row.count) || 0);
      }
    }

    return {
      data: users.map((u) => ({
        ...this.usersService.toSafeUser(u),
        targetCount: targetCountMap.get(u.id) || 0,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Safely deactivates or reactivates a user account.
   * Prevents an admin from deactivating themselves or the last remaining active admin.
   */
  async updateUserActiveStatus(
    targetUserId: string,
    isActive: boolean,
    actingAdmin: SafeUser,
  ) {
    const user = await this.usersRepository.findOne({
      where: { id: targetUserId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!isActive && user.id === actingAdmin.id) {
      throw new BadRequestException(
        'You cannot deactivate your own administrator account.',
      );
    }

    if (!isActive && user.role === UserRole.ADMIN && user.isActive) {
      const activeAdmins = await this.usersRepository.count({
        where: { role: UserRole.ADMIN, isActive: true },
      });
      if (activeAdmins <= 1) {
        throw new BadRequestException(
          'Cannot deactivate the last remaining active administrator account.',
        );
      }
    }

    await this.usersRepository.update({ id: user.id }, { isActive });
    const updated = await this.usersRepository.findOne({
      where: { id: user.id },
    });

    return {
      message: isActive
        ? 'User account reactivated successfully.'
        : 'User account deactivated successfully.',
      user: updated ? this.usersService.toSafeUser(updated) : null,
    };
  }

  /**
   * Securely promotes a USER to ADMIN or demotes another ADMIN to USER.
   * Enforces:
   * - No self-demotion (prevents accidental lockout)
   * - Cannot demote the last remaining active ADMIN account
   */
  async updateUserRole(
    targetUserId: string,
    nextRole: UserRole,
    actingAdmin: SafeUser,
  ) {
    const user = await this.usersRepository.findOne({
      where: { id: targetUserId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (user.role === nextRole) {
      return {
        message: `User already has the ${nextRole} role.`,
        user: this.usersService.toSafeUser(user),
      };
    }

    if (user.id === actingAdmin.id && nextRole !== UserRole.ADMIN) {
      throw new BadRequestException(
        'You cannot demote your own administrator account.',
      );
    }

    if (user.role === UserRole.ADMIN && nextRole === UserRole.USER) {
      const activeAdmins = await this.usersRepository.count({
        where: { role: UserRole.ADMIN, isActive: true },
      });
      if (user.isActive && activeAdmins <= 1) {
        throw new BadRequestException(
          'Cannot demote the last remaining active administrator account.',
        );
      }
    }

    await this.usersRepository.update({ id: user.id }, { role: nextRole });
    const updated = await this.usersRepository.findOne({
      where: { id: user.id },
    });

    return {
      message:
        nextRole === UserRole.ADMIN
          ? `${user.email} has been promoted to ADMIN.`
          : `${user.email} has been demoted to USER.`,
      user: updated ? this.usersService.toSafeUser(updated) : null,
    };
  }

  /**
   * Lists monitored targets across all users with owner name/email and latest check status.
   */
  async listTargets(params: {
    search?: string;
    state?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(params.limit) || 20));
    const search = (params.search || '').trim();
    const state = (params.state || '').trim().toLowerCase();

    const qb = this.targetsRepository
      .createQueryBuilder('target')
      .innerJoin('target.user', 'owner')
      .select([
        'target.id',
        'target.name',
        'target.url',
        'target.isActive',
        'target.isPublic',
        'target.publicSlug',
        'target.createdAt',
        'owner.id',
        'owner.name',
        'owner.email',
      ])
      .orderBy('target.createdAt', 'DESC');

    if (search) {
      qb.andWhere(
        '(target.name ILIKE :q OR target.url ILIKE :q OR owner.name ILIKE :q OR owner.email ILIKE :q)',
        { q: `%${search}%` },
      );
    }

    if (state === 'active') {
      qb.andWhere('target.isActive = true');
    } else if (state === 'paused') {
      qb.andWhere('target.isActive = false');
    }

    const total = await qb.getCount();
    const targets = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    const targetIds = targets.map((t) => t.id);
    const latestCheckMap = new Map<
      string,
      {
        status: CheckStatus;
        responseTime: number | null;
        httpStatusCode: number | null;
        checkedAt: Date;
      }
    >();

    if (targetIds.length > 0) {
      const latestRows = await this.checksRepository
        .createQueryBuilder('check')
        .distinctOn(['check.targetId'])
        .select([
          'check.targetId',
          'check.status',
          'check.responseTime',
          'check.httpStatusCode',
          'check.checkedAt',
        ])
        .where('check.targetId IN (:...targetIds)', { targetIds })
        .orderBy('check.targetId', 'ASC')
        .addOrderBy('check.checkedAt', 'DESC')
        .getMany();

      for (const row of latestRows) {
        latestCheckMap.set(row.targetId, {
          status: row.status,
          responseTime: row.responseTime,
          httpStatusCode: row.httpStatusCode,
          checkedAt: row.checkedAt,
        });
      }
    }

    return {
      data: targets.map((t) => {
        const latest = latestCheckMap.get(t.id);
        return {
          id: t.id,
          name: t.name,
          url: t.url,
          isActive: t.isActive,
          isPublic: t.isPublic,
          publicSlug: t.publicSlug,
          createdAt: t.createdAt,
          owner: {
            id: t.user.id,
            name: t.user.name,
            email: t.user.email,
          },
          currentStatus: latest ? latest.status : 'UNKNOWN',
          latestResponseTime: latest ? latest.responseTime : null,
          latestHttpStatusCode: latest ? latest.httpStatusCode : null,
          lastCheckedAt: latest ? latest.checkedAt : null,
        };
      }),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Lists platform-wide monitoring incidents across all users and targets.
   */
  async listIncidents(params: {
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(params.limit) || 20));
    const status = (params.status || '').trim().toUpperCase();

    const qb = this.incidentsRepository
      .createQueryBuilder('incident')
      .innerJoin('incident.target', 'target')
      .innerJoin('target.user', 'owner')
      .select([
        'incident.id',
        'incident.targetId',
        'incident.status',
        'incident.description',
        'incident.startedAt',
        'incident.resolvedAt',
        'incident.createdAt',
        'target.id',
        'target.name',
        'target.url',
        'owner.id',
        'owner.name',
      ])
      .orderBy('incident.startedAt', 'DESC');

    if (
      status === IncidentStatus.ONGOING ||
      status === IncidentStatus.RESOLVED
    ) {
      qb.andWhere('incident.status = :status', { status });
    }

    const total = await qb.getCount();
    const incidents = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getMany();

    return {
      data: incidents.map((inc) => ({
        id: inc.id,
        targetId: inc.targetId,
        targetName: inc.target?.name || 'Unknown Target',
        targetUrl: inc.target?.url || '',
        ownerName: inc.target?.user?.name || 'Unknown Owner',
        status: inc.status,
        description: inc.description,
        startedAt: inc.startedAt,
        resolvedAt: inc.resolvedAt,
        createdAt: inc.createdAt,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Returns comprehensive, real-time System Health across Backend, PostgreSQL,
   * 1-Minute Monitoring Scheduler (backed by persistent PostgreSQL heartbeats),
   * and Email Delivery Service without exposing credentials or internal secrets.
   */
  async getPlatformHealth(forceEmailVerify = false) {
    const healthCheckStart = Date.now();
    const checkedAt = new Date().toISOString();

    // 1. Database Health (real SELECT 1 connectivity probe)
    let databaseStatus: 'UP' | 'DOWN' = 'DOWN';
    let databaseLatencyMs: number | null = null;
    let databaseError: string | null = null;
    let lastDbSuccessAt: string | null = null;

    const dbStart = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
      databaseLatencyMs = Date.now() - dbStart;
      databaseStatus = 'UP';
      lastDbSuccessAt = new Date().toISOString();
    } catch (err: any) {
      databaseStatus = 'DOWN';
      databaseError =
        err instanceof Error ? err.message : 'Database connectivity check failed';
    }

    // 2. Monitoring Scheduler Health (registered cron + persistent PostgreSQL heartbeat)
    const cronJobs = Array.from(this.schedulerRegistry.getCronJobs().values());
    const activeCronJobs = cronJobs.filter((j) => j.isActive).length;
    const isRegisteredAndEnabled = activeCronJobs > 0;
    const expectedIntervalSeconds = 60;
    const overdueThresholdSeconds = 120; // 2x interval grace window

    let schedulerHeartbeat: SystemHeartbeat | null = null;
    if (databaseStatus === 'UP') {
      schedulerHeartbeat = await this.heartbeatRepository
        .findOne({ where: { serviceKey: SCHEDULER_HEARTBEAT_KEY } })
        .catch(() => null);
    }

    const processUptimeSeconds = Math.floor(process.uptime());
    const lastCycleAt = schedulerHeartbeat?.lastRunAt
      ? schedulerHeartbeat.lastRunAt.toISOString()
      : null;
    const lastSuccessfulCycleAt = schedulerHeartbeat?.lastSuccessAt
      ? schedulerHeartbeat.lastSuccessAt.toISOString()
      : null;
    const secondsSinceLastCycle = schedulerHeartbeat?.lastRunAt
      ? Math.max(
          0,
          Math.floor(
            (Date.now() - schedulerHeartbeat.lastRunAt.getTime()) / 1000,
          ),
        )
      : null;

    let schedulerHealthStatus:
      | 'OPERATIONAL'
      | 'WAITING_FIRST_CYCLE'
      | 'OVERDUE'
      | 'ERROR'
      | 'DISABLED';
    let schedulerNote: string;

    if (!isRegisteredAndEnabled) {
      schedulerHealthStatus = 'DISABLED';
      schedulerNote = 'Monitoring cron job is not registered or is inactive.';
    } else if (!schedulerHeartbeat || !schedulerHeartbeat.lastRunAt) {
      if (processUptimeSeconds < overdueThresholdSeconds) {
        schedulerHealthStatus = 'WAITING_FIRST_CYCLE';
        schedulerNote =
          'Scheduler is registered and waiting for its first 1-minute cycle to complete.';
      } else {
        schedulerHealthStatus = 'OVERDUE';
        schedulerNote =
          'No scheduled cycle has been recorded yet despite server uptime exceeding 2 minutes.';
      }
    } else if (
      secondsSinceLastCycle !== null &&
      secondsSinceLastCycle > overdueThresholdSeconds
    ) {
      schedulerHealthStatus = 'OVERDUE';
      schedulerNote = `Last scheduled cycle ran ${Math.floor(
        secondsSinceLastCycle / 60,
      )}m ${secondsSinceLastCycle % 60}s ago. Scheduler is overdue or the free-tier backend was asleep.`;
    } else if (schedulerHeartbeat.lastStatus === 'ERROR') {
      schedulerHealthStatus = 'ERROR';
      schedulerNote =
        schedulerHeartbeat.lastError ||
        'The last scheduled monitoring cycle encountered an error.';
    } else {
      schedulerHealthStatus = 'OPERATIONAL';
      schedulerNote = 'Scheduled 1-minute monitoring cycles are executing normally.';
    }

    // 3. Email Service Health (real SMTP transporter.verify(), zero test emails sent)
    const emailHealth = await this.emailService.checkHealth(forceEmailVerify);

    // 4. Overall System Status derived strictly from real subsystem health
    let overallStatus: 'OPERATIONAL' | 'DEGRADED' | 'MAJOR_ISSUE' =
      'OPERATIONAL';
    if (databaseStatus === 'DOWN' || schedulerHealthStatus === 'DISABLED') {
      overallStatus = 'MAJOR_ISSUE';
    } else if (
      schedulerHealthStatus !== 'OPERATIONAL' ||
      emailHealth.status !== 'OPERATIONAL'
    ) {
      overallStatus = 'DEGRADED';
    }

    const mem = process.memoryUsage();
    const backendResponseTimeMs = Date.now() - healthCheckStart;

    return {
      // Preserve `status` field for backward compatibility alongside `overallStatus`
      status: overallStatus === 'OPERATIONAL' ? 'HEALTHY' : overallStatus,
      overallStatus,
      timestamp: checkedAt,
      backend: {
        status: 'UP',
        label: 'Online',
        responseTimeMs: backendResponseTimeMs,
        uptimeSeconds: processUptimeSeconds,
        nodeVersion: process.version,
        environment: process.env.NODE_ENV || 'development',
        memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        memoryHeapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        lastCheckedAt: checkedAt,
      },
      database: {
        status: databaseStatus,
        engine: 'PostgreSQL',
        latencyMs: databaseLatencyMs,
        lastSuccessAt: lastDbSuccessAt,
        error: databaseError,
      },
      scheduler: {
        status: isRegisteredAndEnabled ? 'ACTIVE' : 'INACTIVE',
        healthStatus: schedulerHealthStatus,
        registeredJobs: cronJobs.length,
        activeJobs: activeCronJobs,
        expectedIntervalSeconds,
        cronExpression: '0 * * * * *',
        lastCycleAt,
        lastSuccessfulCycleAt,
        secondsSinceLastCycle,
        targetsProcessed: schedulerHeartbeat?.targetsProcessed ?? 0,
        successfulChecks: schedulerHeartbeat?.successfulChecks ?? 0,
        failedChecks: schedulerHeartbeat?.failedChecks ?? 0,
        lastDurationMs: schedulerHeartbeat?.lastDurationMs ?? null,
        lastError: schedulerHeartbeat?.lastError ?? null,
        note: schedulerNote,
      },
      email: emailHealth,
      infrastructureNote:
        'On free cloud tiers (such as Render Free Web Service), the backend may sleep after inactivity. Automated 1-minute checks cannot execute while the backend is asleep, and WebWatch cannot detect its own complete backend outage internally — use external monitoring (e.g., UptimeRobot) on /health for independent outage detection.',
    };
  }
}
