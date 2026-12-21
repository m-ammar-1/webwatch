import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CheckStatus, MonitoringCheck } from './entities/monitoring-check.entity';
import { TargetsService } from '../targets/targets.service';
import { QueryChecksDto } from './dto/query-checks.dto';

export type AnalyticsPeriod = '24h' | '7d' | '30d';

export interface PeriodUptimeStats {
  period: AnalyticsPeriod;
  totalChecks: number;
  successfulChecks: number;
  failedChecks: number;
  uptimePercentage: number | null;
}

const PERIOD_HOURS: Record<AnalyticsPeriod, number> = {
  '24h': 24,
  '7d': 24 * 7,
  '30d': 24 * 30,
};

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

@Injectable()
export class ChecksService {
  constructor(
    @InjectRepository(MonitoringCheck)
    private readonly checksRepository: Repository<MonitoringCheck>,
    private readonly targetsService: TargetsService,
  ) {}

  /**
   * Saves a single monitoring check record in PostgreSQL (UTC timestamp).
   */
  async recordCheck(data: {
    targetId: string;
    status: CheckStatus;
    responseTime: number | null;
    httpStatusCode: number | null;
    errorMessage: string | null;
    checkedAt?: Date;
  }): Promise<MonitoringCheck> {
    const check = this.checksRepository.create({
      targetId: data.targetId,
      status: data.status,
      responseTime: data.responseTime,
      httpStatusCode: data.httpStatusCode,
      errorMessage: data.errorMessage,
      checkedAt: data.checkedAt ?? new Date(),
    });
    return this.checksRepository.save(check);
  }

  /**
   * Returns paginated monitoring history for an owned target,
   * supporting optional status and date-range filters.
   * Date-only "to" strings (YYYY-MM-DD) include the entire end day through 23:59:59.999Z.
   */
  async getPaginatedHistory(
    targetId: string,
    userId: string,
    query: QueryChecksDto,
  ) {
    await this.targetsService.findOneOwned(targetId, userId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const fromDate = query.from ? new Date(query.from.trim()) : null;
    const toDate = query.to ? this.parseEndDate(query.to) : null;

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException(
        '"from" date must be earlier than or equal to "to" date',
      );
    }

    const qb = this.checksRepository
      .createQueryBuilder('check')
      .where('check.targetId = :targetId', { targetId });

    if (query.status) {
      qb.andWhere('check.status = :status', { status: query.status });
    }

    if (fromDate) {
      qb.andWhere('check.checkedAt >= :from', { from: fromDate });
    }

    if (toDate) {
      qb.andWhere('check.checkedAt <= :to', { to: toDate });
    }

    qb.orderBy('check.checkedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  /**
   * Calculates uptime percentages from real PostgreSQL check records
   * for 24h, 7d, and 30d periods.
   */
  async getUptimeForOwnedTarget(
    targetId: string,
    userId: string,
    period: AnalyticsPeriod = '24h',
  ) {
    await this.targetsService.findOneOwned(targetId, userId);
    const normalizedPeriod = this.normalizePeriod(period);
    const periods = await this.calculateAllPeriodsForTargetId(targetId);

    return {
      targetId,
      selectedPeriod: normalizedPeriod,
      selected: periods[normalizedPeriod],
      periods,
      note: 'Uptime percentage is an estimate based on recorded monitoring checks within each time period.',
    };
  }

  /**
   * Internal helper used by both authenticated analytics and public status pages.
   */
  async calculateAllPeriodsForTargetId(
    targetId: string,
  ): Promise<Record<AnalyticsPeriod, PeriodUptimeStats>> {
    const [last24h, last7d, last30d] = await Promise.all([
      this.calculatePeriodUptime(targetId, '24h'),
      this.calculatePeriodUptime(targetId, '7d'),
      this.calculatePeriodUptime(targetId, '30d'),
    ]);

    return {
      '24h': last24h,
      '7d': last7d,
      '30d': last30d,
    };
  }

  /**
   * Computes accurate full-period response-time summary metrics (avg, min, max)
   * directly in PostgreSQL across the entire selected time window (24h/7d/30d),
   * while returning up to the latest 200 chronological points for Recharts.
   */
  async getResponseTimesForOwnedTarget(
    targetId: string,
    userId: string,
    period: AnalyticsPeriod = '24h',
  ) {
    await this.targetsService.findOneOwned(targetId, userId);
    const normalizedPeriod = this.normalizePeriod(period);
    const since = new Date(
      Date.now() - PERIOD_HOURS[normalizedPeriod] * 60 * 60 * 1000,
    );

    const [aggregateRow, recentChecks] = await Promise.all([
      this.checksRepository
        .createQueryBuilder('check')
        .select('AVG(check.responseTime)', 'avg')
        .addSelect('MIN(check.responseTime)', 'min')
        .addSelect('MAX(check.responseTime)', 'max')
        .addSelect('COUNT(*)', 'totalCount')
        .where('check.targetId = :targetId', { targetId })
        .andWhere('check.checkedAt >= :since', { since })
        .getRawOne<{
          avg: string | null;
          min: string | null;
          max: string | null;
          totalCount: string;
        }>(),
      this.checksRepository
        .createQueryBuilder('check')
        .where('check.targetId = :targetId', { targetId })
        .andWhere('check.checkedAt >= :since', { since })
        .orderBy('check.checkedAt', 'DESC')
        .take(200)
        .getMany(),
    ]);

    const latestResponseTime =
      recentChecks.length > 0 ? recentChecks[0].responseTime : null;
    const averageResponseTime =
      aggregateRow?.avg !== null && aggregateRow?.avg !== undefined
        ? Math.round(parseFloat(aggregateRow.avg))
        : null;
    const minResponseTime =
      aggregateRow?.min !== null && aggregateRow?.min !== undefined
        ? parseInt(aggregateRow.min, 10)
        : null;
    const maxResponseTime =
      aggregateRow?.max !== null && aggregateRow?.max !== undefined
        ? parseInt(aggregateRow.max, 10)
        : null;

    const ordered = recentChecks.slice().reverse();

    return {
      targetId,
      period: normalizedPeriod,
      totalChecksInPeriod: parseInt(aggregateRow?.totalCount || '0', 10),
      latestResponseTime,
      averageResponseTime,
      minResponseTime,
      maxResponseTime,
      points: ordered.map((check) => ({
        id: check.id,
        checkedAt: check.checkedAt,
        responseTime: check.responseTime,
        status: check.status,
        httpStatusCode: check.httpStatusCode,
      })),
    };
  }

  private async calculatePeriodUptime(
    targetId: string,
    period: AnalyticsPeriod,
  ): Promise<PeriodUptimeStats> {
    const since = new Date(Date.now() - PERIOD_HOURS[period] * 60 * 60 * 1000);

    const row = await this.checksRepository
      .createQueryBuilder('check')
      .select('COUNT(*)', 'total')
      .addSelect(
        `SUM(CASE WHEN check.status = :upStatus THEN 1 ELSE 0 END)`,
        'successful',
      )
      .where('check.targetId = :targetId', { targetId })
      .andWhere('check.checkedAt >= :since', { since })
      .setParameter('upStatus', CheckStatus.UP)
      .getRawOne<{ total: string; successful: string | null }>();

    const totalChecks = parseInt(row?.total || '0', 10);
    const successfulChecks = parseInt(row?.successful || '0', 10);
    const failedChecks = totalChecks - successfulChecks;
    const uptimePercentage =
      totalChecks > 0
        ? Number(((successfulChecks / totalChecks) * 100).toFixed(2))
        : null;

    return {
      period,
      totalChecks,
      successfulChecks,
      failedChecks,
      uptimePercentage,
    };
  }

  private parseEndDate(rawTo: string): Date {
    const trimmed = rawTo.trim();
    if (DATE_ONLY_PATTERN.test(trimmed)) {
      return new Date(`${trimmed}T23:59:59.999Z`);
    }
    return new Date(trimmed);
  }

  private normalizePeriod(period?: string): AnalyticsPeriod {
    if (period === '7d' || period === '30d' || period === '24h') {
      return period;
    }
    return '24h';
  }
}
