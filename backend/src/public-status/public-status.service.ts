import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import { MonitoringCheck } from '../checks/entities/monitoring-check.entity';
import { Incident, IncidentStatus } from '../incidents/entities/incident.entity';
import { ChecksService } from '../checks/checks.service';

@Injectable()
export class PublicStatusService {
  constructor(
    @InjectRepository(MonitoredTarget)
    private readonly targetsRepository: Repository<MonitoredTarget>,
    @InjectRepository(MonitoringCheck)
    private readonly checksRepository: Repository<MonitoringCheck>,
    @InjectRepository(Incident)
    private readonly incidentsRepository: Repository<Incident>,
    private readonly checksService: ChecksService,
  ) {}

  /**
   * Returns public-safe availability data for an explicitly public status page.
   * Never exposes user identity, credentials, internal IDs, or sensitive error internals.
   */
  async getPublicStatusBySlug(slug: string) {
    const normalizedSlug = (slug || '').trim().toLowerCase();

    const target = await this.targetsRepository.findOne({
      where: { publicSlug: normalizedSlug, isPublic: true },
    });

    if (!target) {
      throw new NotFoundException('Public status page not found');
    }

    const [recentChecks, recentIncidents, uptime] = await Promise.all([
      this.checksRepository.find({
        where: { targetId: target.id },
        order: { checkedAt: 'DESC' },
        take: 30,
      }),
      this.incidentsRepository.find({
        where: { targetId: target.id },
        order: { startedAt: 'DESC' },
        take: 10,
      }),
      this.checksService.calculateAllPeriodsForTargetId(target.id),
    ]);

    const latestCheck = recentChecks.length > 0 ? recentChecks[0] : null;

    return {
      name: target.name,
      description: target.description,
      publicSlug: target.publicSlug,
      monitoringActive: target.isActive,
      currentStatus: latestCheck ? latestCheck.status : 'UNKNOWN',
      latestResponseTime: latestCheck ? latestCheck.responseTime : null,
      lastCheckedAt: latestCheck ? latestCheck.checkedAt : null,
      uptime,
      uptimeNote:
        'Uptime percentage is estimated from periodic monitoring checks.',
      recentIncidents: recentIncidents.map((incident) => ({
        status: incident.status,
        startedAt: incident.startedAt,
        resolvedAt: incident.resolvedAt,
        summary:
          incident.status === IncidentStatus.ONGOING
            ? 'Service disruption currently ongoing'
            : 'Service disruption resolved',
      })),
      recentHistory: recentChecks
        .slice()
        .reverse()
        .map((check) => ({
          status: check.status,
          responseTime: check.responseTime,
          httpStatusCode: check.httpStatusCode,
          checkedAt: check.checkedAt,
        })),
    };
  }
}
