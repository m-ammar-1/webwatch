import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import * as crypto from 'node:crypto';
import { MonitoredTarget } from './entities/monitored-target.entity';
import {
  CheckStatus,
  MonitoringCheck,
} from '../checks/entities/monitoring-check.entity';
import { Incident, IncidentStatus } from '../incidents/entities/incident.entity';
import { SsrfService } from '../monitoring/ssrf.service';
import { CreateTargetDto } from './dto/create-target.dto';
import { UpdateTargetDto } from './dto/update-target.dto';

export interface TargetWithSummary extends MonitoredTarget {
  currentStatus: CheckStatus | 'UNKNOWN';
  latestResponseTime: number | null;
  latestHttpStatusCode: number | null;
  lastCheckedAt: Date | null;
  uptime24h: number | null;
  hasOngoingIncident: boolean;
}

@Injectable()
export class TargetsService {
  constructor(
    @InjectRepository(MonitoredTarget)
    private readonly targetsRepository: Repository<MonitoredTarget>,
    @InjectRepository(MonitoringCheck)
    private readonly checksRepository: Repository<MonitoringCheck>,
    @InjectRepository(Incident)
    private readonly incidentsRepository: Repository<Incident>,
    private readonly ssrfService: SsrfService,
  ) {}

  /**
   * Lists all monitoring targets owned by the authenticated user using batched
   * PostgreSQL queries (avoiding N+1 queries) to attach latest status, response time,
   * 24h uptime, and ongoing incident flags.
   */
  async findAllByUser(userId: string): Promise<TargetWithSummary[]> {
    const targets = await this.targetsRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    if (targets.length === 0) {
      return [];
    }

    return this.enrichTargetsBatch(targets);
  }

  /**
   * Fetches a single target and verifies that it belongs to the requesting user.
   * Throws 404 if not found, or 403 if owned by another user.
   */
  async findOneOwned(targetId: string, userId: string): Promise<MonitoredTarget> {
    const target = await this.targetsRepository.findOne({
      where: { id: targetId },
    });

    if (!target) {
      throw new NotFoundException('Monitoring target not found');
    }

    if (target.userId !== userId) {
      throw new ForbiddenException(
        'You do not have permission to access this monitoring target',
      );
    }

    return target;
  }

  /**
   * Returns a single owned target enriched with its latest status & 24h uptime.
   */
  async findOneOwnedWithSummary(
    targetId: string,
    userId: string,
  ): Promise<TargetWithSummary> {
    const target = await this.findOneOwned(targetId, userId);
    const [enriched] = await this.enrichTargetsBatch([target]);
    return enriched;
  }

  /**
   * Creates a new monitoring target after running full URL + SSRF validation
   * and preventing duplicate URLs for the same user.
   */
  async create(userId: string, dto: CreateTargetDto): Promise<TargetWithSummary> {
    const { normalizedUrl } = await this.ssrfService.validateAndResolve(dto.url);

    // Prevent duplicate URLs for the same user
    const existing = await this.targetsRepository.findOne({
      where: { userId, url: normalizedUrl },
    });

    if (existing) {
      throw new ConflictException('You are already monitoring this URL');
    }

    const isPublic = dto.isPublic ?? false;
    let publicSlug: string | null = null;

    if (dto.publicSlug) {
      await this.ensureSlugAvailable(dto.publicSlug);
      publicSlug = dto.publicSlug.trim().toLowerCase();
    } else if (isPublic) {
      publicSlug = await this.generateUniqueSlug(dto.name);
    }

    const target = this.targetsRepository.create({
      name: dto.name.trim(),
      url: normalizedUrl,
      description: dto.description?.trim() || null,
      userId,
      isActive: dto.isActive ?? true,
      isPublic,
      publicSlug,
    });

    const saved = await this.saveWithConflictHandling(target);
    const [enriched] = await this.enrichTargetsBatch([saved]);
    return enriched;
  }

  /**
   * Updates an owned target's name, URL, description, active state, or public status settings.
   * Ensures an active public target always retains a valid unique publicSlug.
   */
  async update(
    targetId: string,
    userId: string,
    dto: UpdateTargetDto,
  ): Promise<TargetWithSummary> {
    const target = await this.findOneOwned(targetId, userId);

    if (dto.name !== undefined) {
      target.name = dto.name.trim();
    }

    if (dto.url !== undefined) {
      const { normalizedUrl } = await this.ssrfService.validateAndResolve(dto.url);
      if (normalizedUrl !== target.url) {
        const duplicate = await this.targetsRepository.findOne({
          where: { userId, url: normalizedUrl },
        });
        if (duplicate && duplicate.id !== target.id) {
          throw new ConflictException('You are already monitoring this URL');
        }
        target.url = normalizedUrl;
      }
    }

    if (dto.description !== undefined) {
      target.description = dto.description ? dto.description.trim() : null;
    }

    if (dto.isActive !== undefined) {
      target.isActive = dto.isActive;
    }

    if (dto.publicSlug !== undefined) {
      if (dto.publicSlug === null) {
        target.publicSlug = null;
      } else {
        const normalizedSlug = dto.publicSlug.trim().toLowerCase();
        if (normalizedSlug !== target.publicSlug) {
          await this.ensureSlugAvailable(normalizedSlug);
        }
        target.publicSlug = normalizedSlug;
      }
    }

    if (dto.isPublic !== undefined) {
      target.isPublic = dto.isPublic;
    }

    // Invariant: an active public status page must always have a non-null slug
    if (target.isPublic && !target.publicSlug) {
      target.publicSlug = await this.generateUniqueSlug(target.name);
    }

    const updated = await this.saveWithConflictHandling(target);
    const [enriched] = await this.enrichTargetsBatch([updated]);
    return enriched;
  }

  /**
   * Deletes an owned target. Cascading foreign keys in PostgreSQL automatically
   * delete its associated monitoring checks and incidents.
   */
  async remove(targetId: string, userId: string): Promise<{ message: string; id: string }> {
    const target = await this.findOneOwned(targetId, userId);
    await this.targetsRepository.remove(target);
    return {
      message: 'Monitoring target deleted successfully',
      id: targetId,
    };
  }

  /**
   * Pauses or resumes scheduled monitoring for an owned target.
   */
  async toggleActive(targetId: string, userId: string): Promise<TargetWithSummary> {
    const target = await this.findOneOwned(targetId, userId);
    target.isActive = !target.isActive;
    const saved = await this.targetsRepository.save(target);
    const [enriched] = await this.enrichTargetsBatch([saved]);
    return enriched;
  }

  /**
   * Batches latest check, 24h uptime, and ongoing incident lookups across all
   * provided targets in 3 SQL queries total (constant query count, no N+1).
   */
  private async enrichTargetsBatch(
    targets: MonitoredTarget[],
  ): Promise<TargetWithSummary[]> {
    if (targets.length === 0) return [];

    const targetIds = targets.map((t) => t.id);
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [latestChecks, uptimeRows, ongoingIncidents] = await Promise.all([
      // 1. Latest check per target using PostgreSQL DISTINCT ON
      this.checksRepository
        .createQueryBuilder('check')
        .distinctOn(['check.targetId'])
        .where('check.targetId IN (:...targetIds)', { targetIds })
        .orderBy('check.targetId', 'ASC')
        .addOrderBy('check.checkedAt', 'DESC')
        .getMany(),

      // 2. 24-hour uptime aggregates grouped by target_id
      this.checksRepository
        .createQueryBuilder('check')
        .select('check.targetId', 'targetId')
        .addSelect('COUNT(*)', 'total')
        .addSelect(
          `SUM(CASE WHEN check.status = :upStatus THEN 1 ELSE 0 END)`,
          'successful',
        )
        .where('check.targetId IN (:...targetIds)', { targetIds })
        .andWhere('check.checkedAt >= :since24h', { since24h })
        .setParameter('upStatus', CheckStatus.UP)
        .groupBy('check.targetId')
        .getRawMany<{ targetId: string; total: string; successful: string | null }>(),

      // 3. Active ONGOING incidents across all targetIds
      this.incidentsRepository.find({
        select: ['targetId'],
        where: {
          targetId: In(targetIds),
          status: IncidentStatus.ONGOING,
        },
      }),
    ]);

    const latestByTarget = new Map<string, MonitoringCheck>();
    for (const check of latestChecks) {
      latestByTarget.set(check.targetId, check);
    }

    const uptimeByTarget = new Map<string, number | null>();
    for (const row of uptimeRows) {
      const total = parseInt(row.total || '0', 10);
      const successful = parseInt(row.successful || '0', 10);
      uptimeByTarget.set(
        row.targetId,
        total > 0 ? Number(((successful / total) * 100).toFixed(2)) : null,
      );
    }

    const ongoingTargetIds = new Set(ongoingIncidents.map((i) => i.targetId));

    return targets.map((target) => {
      const latestCheck = latestByTarget.get(target.id) || null;
      return {
        ...target,
        currentStatus: latestCheck ? latestCheck.status : 'UNKNOWN',
        latestResponseTime: latestCheck ? latestCheck.responseTime : null,
        latestHttpStatusCode: latestCheck ? latestCheck.httpStatusCode : null,
        lastCheckedAt: latestCheck ? latestCheck.checkedAt : null,
        uptime24h: uptimeByTarget.has(target.id)
          ? (uptimeByTarget.get(target.id) ?? null)
          : null,
        hasOngoingIncident: ongoingTargetIds.has(target.id),
      };
    });
  }

  private async saveWithConflictHandling(
    target: MonitoredTarget,
  ): Promise<MonitoredTarget> {
    try {
      return await this.targetsRepository.save(target);
    } catch (err: any) {
      // Map PostgreSQL unique constraint violations (23505) to 409 Conflict
      if (err?.code === '23505' || err?.driverError?.code === '23505') {
        const constraint = err?.constraint || err?.driverError?.constraint || '';
        if (constraint.includes('public_slug')) {
          throw new ConflictException('That public status slug is already in use');
        }
        throw new ConflictException('You are already monitoring this URL');
      }
      throw err;
    }
  }

  private async ensureSlugAvailable(slug: string): Promise<void> {
    const normalized = slug.trim().toLowerCase();
    const existing = await this.targetsRepository.findOne({
      where: { publicSlug: normalized },
    });
    if (existing) {
      throw new ConflictException(
        `Public status slug "${normalized}" is already in use`,
      );
    }
  }

  private async generateUniqueSlug(name: string): Promise<string> {
    const base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'status-page';

    const existing = await this.targetsRepository.findOne({
      where: { publicSlug: base },
    });
    if (!existing) {
      return base;
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const suffix = crypto.randomBytes(3).toString('hex');
      const candidate = `${base}-${suffix}`;
      const taken = await this.targetsRepository.findOne({
        where: { publicSlug: candidate },
      });
      if (!taken) {
        return candidate;
      }
    }

    return `${base}-${crypto.randomBytes(6).toString('hex')}`;
  }
}
