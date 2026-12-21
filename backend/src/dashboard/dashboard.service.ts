import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CheckStatus,
  MonitoringCheck,
} from '../checks/entities/monitoring-check.entity';
import { Incident, IncidentStatus } from '../incidents/entities/incident.entity';
import { TargetsService } from '../targets/targets.service';

@Injectable()
export class DashboardService {
  constructor(
    private readonly targetsService: TargetsService,
    @InjectRepository(MonitoringCheck)
    private readonly checksRepository: Repository<MonitoringCheck>,
    @InjectRepository(Incident)
    private readonly incidentsRepository: Repository<Incident>,
  ) {}

  /**
   * Aggregates real-time dashboard metrics, target statuses, recent incidents,
   * and recent response-time points strictly for the authenticated user.
   */
  async getSummary(userId: string) {
    const targets = await this.targetsService.findAllByUser(userId);
    const targetIds = targets.map((t) => t.id);

    const totalTargets = targets.length;
    const activeTargets = targets.filter((t) => t.isActive).length;
    const pausedTargets = totalTargets - activeTargets;
    const upTargets = targets.filter((t) => t.currentStatus === CheckStatus.UP).length;
    const downTargets = targets.filter((t) => t.currentStatus === CheckStatus.DOWN).length;
    const uncheckedTargets = targets.filter((t) => t.currentStatus === 'UNKNOWN').length;

    if (targetIds.length === 0) {
      return {
        summary: {
          totalTargets: 0,
          activeTargets: 0,
          pausedTargets: 0,
          upTargets: 0,
          downTargets: 0,
          uncheckedTargets: 0,
          ongoingIncidents: 0,
          averageResponseTime: null,
          overallUptimePercentage: null,
        },
        targets: [],
        recentIncidents: [],
        recentChecks: [],
        responseTimeTrend: [],
      };
    }

    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [aggregateRow, recentIncidents, ongoingCount, recentChecks] =
      await Promise.all([
        this.checksRepository
          .createQueryBuilder('check')
          .select('COUNT(*)', 'totalChecks')
          .addSelect(
            `SUM(CASE WHEN check.status = :upStatus THEN 1 ELSE 0 END)`,
            'successfulChecks',
          )
          .addSelect('AVG(check.responseTime)', 'avgResponseTime')
          .where('check.targetId IN (:...targetIds)', { targetIds })
          .andWhere('check.checkedAt >= :since24h', { since24h })
          .setParameter('upStatus', CheckStatus.UP)
          .getRawOne<{
            totalChecks: string;
            successfulChecks: string | null;
            avgResponseTime: string | null;
          }>(),
        this.incidentsRepository
          .createQueryBuilder('incident')
          .innerJoinAndSelect('incident.target', 'target')
          .where('target.userId = :userId', { userId })
          .orderBy('incident.startedAt', 'DESC')
          .take(10)
          .getMany(),
        this.incidentsRepository
          .createQueryBuilder('incident')
          .innerJoin('incident.target', 'target')
          .where('target.userId = :userId', { userId })
          .andWhere('incident.status = :status', {
            status: IncidentStatus.ONGOING,
          })
          .getCount(),
        this.checksRepository
          .createQueryBuilder('check')
          .innerJoinAndSelect('check.target', 'target')
          .where('check.targetId IN (:...targetIds)', { targetIds })
          .andWhere('check.checkedAt >= :since24h', { since24h })
          .orderBy('check.checkedAt', 'DESC')
          .take(40)
          .getMany(),
      ]);

    const totalChecks = parseInt(aggregateRow?.totalChecks || '0', 10);
    const successfulChecks = parseInt(aggregateRow?.successfulChecks || '0', 10);
    const overallUptimePercentage =
      totalChecks > 0
        ? Number(((successfulChecks / totalChecks) * 100).toFixed(2))
        : null;
    const averageResponseTime = aggregateRow?.avgResponseTime
      ? Math.round(parseFloat(aggregateRow.avgResponseTime))
      : null;

    return {
      summary: {
        totalTargets,
        activeTargets,
        pausedTargets,
        upTargets,
        downTargets,
        uncheckedTargets,
        ongoingIncidents: ongoingCount,
        averageResponseTime,
        overallUptimePercentage,
      },
      targets,
      recentIncidents: recentIncidents.map((incident) => ({
        id: incident.id,
        targetId: incident.targetId,
        targetName: incident.target?.name || 'Unknown Target',
        targetUrl: incident.target?.url || '',
        startedAt: incident.startedAt,
        resolvedAt: incident.resolvedAt,
        status: incident.status,
        description: incident.description,
      })),
      recentChecks: recentChecks.slice(0, 20).map((check) => ({
        id: check.id,
        targetId: check.targetId,
        targetName: check.target?.name || 'Target',
        targetUrl: check.target?.url || '',
        checkedAt: check.checkedAt,
        responseTime: check.responseTime,
        httpStatusCode: check.httpStatusCode,
        errorMessage: check.errorMessage,
        status: check.status,
      })),
      responseTimeTrend: [...recentChecks].reverse().map((check) => ({
        id: check.id,
        targetId: check.targetId,
        targetName: check.target?.name || 'Target',
        checkedAt: check.checkedAt,
        responseTime: check.responseTime,
        httpStatusCode: check.httpStatusCode,
        status: check.status,
      })),
    };
  }
}
