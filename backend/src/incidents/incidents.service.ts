import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Incident, IncidentStatus } from './entities/incident.entity';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import {
  CheckStatus,
  MonitoringCheck,
} from '../checks/entities/monitoring-check.entity';
import { TargetsService } from '../targets/targets.service';
import { UsersService } from '../users/users.service';
import { EmailService } from '../email/email.service';
import { QueryIncidentsDto } from './dto/query-incidents.dto';

export interface IncidentResponseItem {
  id: string;
  targetId: string;
  targetName: string;
  targetUrl: string;
  startedAt: Date;
  resolvedAt: Date | null;
  status: IncidentStatus;
  description: string;
  createdAt: Date;
}

@Injectable()
export class IncidentsService {
  private readonly logger = new Logger(IncidentsService.name);

  constructor(
    @InjectRepository(Incident)
    private readonly incidentsRepository: Repository<Incident>,
    private readonly targetsService: TargetsService,
    private readonly usersService: UsersService,
    private readonly emailService: EmailService,
  ) {}

  /**
   * Automatic incident lifecycle state machine backed by a PostgreSQL partial
   * unique index (UQ_incidents_one_ongoing_per_target):
   * - DOWN with no ongoing incident  -> create ONGOING incident (handles 23505 race safely)
   * - DOWN with ongoing incident     -> keep existing incident, refresh description
   * - UP with ongoing incident(s)    -> resolve ALL ongoing incidents for this target
   * - UP with no ongoing incident    -> no action
   */
  async handleCheckResult(
    target: MonitoredTarget,
    check: MonitoringCheck,
  ): Promise<Incident | null> {
    if (check.status === CheckStatus.DOWN) {
      const description = this.buildDescription(target, check);

      const ongoingIncident = await this.incidentsRepository.findOne({
        where: {
          targetId: target.id,
          status: IncidentStatus.ONGOING,
        },
        order: { startedAt: 'DESC' },
      });

      if (!ongoingIncident) {
        const created = this.incidentsRepository.create({
          targetId: target.id,
          startedAt: check.checkedAt,
          resolvedAt: null,
          status: IncidentStatus.ONGOING,
          description,
        });

        try {
          const savedIncident = await this.incidentsRepository.save(created);
          // Notify target owner ONCE when a new DOWN incident opens (never crashes monitoring)
          await this.notifyOwnerSafely(target, savedIncident, 'DOWN', check);
          return savedIncident;
        } catch (err: any) {
          // PostgreSQL 23505 = unique_violation on UQ_incidents_one_ongoing_per_target
          // Another concurrent worker created the ONGOING incident milliseconds earlier
          if (err?.code === '23505' || err?.driverError?.code === '23505') {
            const existing = await this.incidentsRepository.findOne({
              where: {
                targetId: target.id,
                status: IncidentStatus.ONGOING,
              },
              order: { startedAt: 'DESC' },
            });
            if (existing) {
              existing.description = description;
              return this.incidentsRepository.save(existing);
            }
          }
          throw err;
        }
      }

      if (ongoingIncident.description !== description) {
        ongoingIncident.description = description;
        return this.incidentsRepository.save(ongoingIncident);
      }
      return ongoingIncident;
    }

    // Target is UP: resolve ALL ongoing incidents for this target so none can linger
    const ongoingIncidents = await this.incidentsRepository.find({
      where: {
        targetId: target.id,
        status: IncidentStatus.ONGOING,
      },
      order: { startedAt: 'DESC' },
    });

    if (ongoingIncidents.length === 0) {
      return null;
    }

    for (const incident of ongoingIncidents) {
      incident.status = IncidentStatus.RESOLVED;
      incident.resolvedAt = check.checkedAt;
    }

    const saved = await this.incidentsRepository.save(ongoingIncidents);
    // Notify target owner ONCE on recovery (DOWN -> UP)
    await this.notifyOwnerSafely(target, saved[0], 'RECOVERY', check);
    return saved[0];
  }

  /**
   * Sends a downtime or recovery email to the target owner if notifications are enabled.
   * Deduplicated via downNotifiedAt / recoveryNotifiedAt timestamps and wrapped in try/catch
   * so SMTP issues never interrupt the monitoring scheduler or check recording.
   */
  private async notifyOwnerSafely(
    target: MonitoredTarget,
    incident: Incident,
    type: 'DOWN' | 'RECOVERY',
    check: MonitoringCheck,
  ): Promise<void> {
    try {
      if (type === 'DOWN' && incident.downNotifiedAt) return;
      if (type === 'RECOVERY' && incident.recoveryNotifiedAt) return;

      const owner = await this.usersService.findById(target.userId);
      if (
        !owner ||
        !owner.isActive ||
        !owner.emailVerified ||
        !owner.emailNotificationsEnabled
      ) {
        return;
      }

      await this.emailService.sendIncidentNotificationEmail({
        to: owner.email,
        name: owner.name,
        targetName: target.name,
        targetUrl: target.url,
        type,
        description: incident.description,
        occurredAt: incident.startedAt,
        resolvedAt: incident.resolvedAt,
        httpStatusCode: check.httpStatusCode,
      });

      const notifiedAt = new Date();
      if (type === 'DOWN') {
        await this.incidentsRepository.update(
          { id: incident.id },
          { downNotifiedAt: notifiedAt },
        );
        incident.downNotifiedAt = notifiedAt;
      } else {
        await this.incidentsRepository.update(
          { id: incident.id },
          { recoveryNotifiedAt: notifiedAt },
        );
        incident.recoveryNotifiedAt = notifiedAt;
      }
    } catch (err: any) {
      this.logger.warn(
        `Incident ${type} notification email failed for target ${target.id} (monitoring unaffected): ${
          err?.message || String(err)
        }`,
      );
    }
  }

  /**
   * Lists all ongoing incidents (untruncated) plus paginated resolved incidents
   * across all targets owned by the authenticated user.
   */
  async findAllForUser(userId: string, query: QueryIncidentsDto = {}) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const ongoingPromise =
      query.status === IncidentStatus.RESOLVED
        ? Promise.resolve([] as Incident[])
        : this.incidentsRepository
            .createQueryBuilder('incident')
            .innerJoinAndSelect('incident.target', 'target')
            .where('target.userId = :userId', { userId })
            .andWhere('incident.status = :status', {
              status: IncidentStatus.ONGOING,
            })
            .orderBy('incident.startedAt', 'DESC')
            .getMany();

    const resolvedPromise =
      query.status === IncidentStatus.ONGOING
        ? Promise.resolve([[], 0] as [Incident[], number])
        : this.incidentsRepository
            .createQueryBuilder('incident')
            .innerJoinAndSelect('incident.target', 'target')
            .where('target.userId = :userId', { userId })
            .andWhere('incident.status = :status', {
              status: IncidentStatus.RESOLVED,
            })
            .orderBy('incident.startedAt', 'DESC')
            .skip((page - 1) * limit)
            .take(limit)
            .getManyAndCount();

    const [ongoingRows, [resolvedRows, totalResolved]] = await Promise.all([
      ongoingPromise,
      resolvedPromise,
    ]);

    return this.buildResponse(ongoingRows, resolvedRows, totalResolved, page, limit);
  }

  /**
   * Lists all ongoing incidents plus paginated resolved incidents for a single owned target.
   */
  async findByTarget(
    targetId: string,
    userId: string,
    query: QueryIncidentsDto = {},
  ) {
    const target = await this.targetsService.findOneOwned(targetId, userId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const ongoingPromise =
      query.status === IncidentStatus.RESOLVED
        ? Promise.resolve([] as Incident[])
        : this.incidentsRepository.find({
            where: { targetId, status: IncidentStatus.ONGOING },
            order: { startedAt: 'DESC' },
          });

    const resolvedPromise =
      query.status === IncidentStatus.ONGOING
        ? Promise.resolve([[], 0] as [Incident[], number])
        : this.incidentsRepository.findAndCount({
            where: { targetId, status: IncidentStatus.RESOLVED },
            order: { startedAt: 'DESC' },
            skip: (page - 1) * limit,
            take: limit,
          });

    const [ongoingRows, [resolvedRows, totalResolved]] = await Promise.all([
      ongoingPromise,
      resolvedPromise,
    ]);

    const attachTarget = (rows: Incident[]) =>
      rows.map((item) => ({ ...item, target }));

    return this.buildResponse(
      attachTarget(ongoingRows),
      attachTarget(resolvedRows),
      totalResolved,
      page,
      limit,
    );
  }

  private buildResponse(
    ongoingRows: Incident[],
    resolvedRows: Incident[],
    totalResolved: number,
    page: number,
    limit: number,
  ) {
    const mapItem = (incident: Incident): IncidentResponseItem => ({
      id: incident.id,
      targetId: incident.targetId,
      targetName: incident.target?.name || 'Unknown Target',
      targetUrl: incident.target?.url || '',
      startedAt: incident.startedAt,
      resolvedAt: incident.resolvedAt,
      status: incident.status,
      description: incident.description,
      createdAt: incident.createdAt,
    });

    const ongoing = ongoingRows.map(mapItem);
    const resolved = resolvedRows.map(mapItem);

    return {
      ongoing,
      resolved,
      all: [...ongoing, ...resolved],
      counts: {
        ongoing: ongoing.length,
        resolved: totalResolved,
        total: ongoing.length + totalResolved,
      },
      meta: {
        page,
        limit,
        totalResolved,
        totalPages: Math.max(1, Math.ceil(totalResolved / limit)),
      },
    };
  }

  private buildDescription(
    target: MonitoredTarget,
    check: MonitoringCheck,
  ): string {
    if (check.httpStatusCode) {
      return `${target.name} returned HTTP ${check.httpStatusCode}${
        check.errorMessage ? ` (${check.errorMessage})` : ''
      }`;
    }
    return `${target.name} is unreachable: ${
      check.errorMessage || 'Connection failed'
    }`;
  }
}
