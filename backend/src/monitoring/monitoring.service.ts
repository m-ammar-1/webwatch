import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import axios from 'axios';
import * as http from 'node:http';
import * as https from 'node:https';
import { performance } from 'node:perf_hooks';
import { MonitoredTarget } from '../targets/entities/monitored-target.entity';
import { SystemHeartbeat } from './entities/system-heartbeat.entity';
import {
  CheckStatus,
  MonitoringCheck,
} from '../checks/entities/monitoring-check.entity';
import { Incident } from '../incidents/entities/incident.entity';
import { TargetsService } from '../targets/targets.service';
import { ChecksService } from '../checks/checks.service';
import { IncidentsService } from '../incidents/incidents.service';
import { SsrfService } from './ssrf.service';

const TOTAL_CHECK_DEADLINE_MS = 10_000;
const MAX_REDIRECTS = 5;
const MAX_REQUEST_BODY_BYTES = 1024 * 1024; // 1 MB cap
const SCHEDULER_BATCH_SIZE = 5;
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);
const HEAD_FALLBACK_STATUS_CODES = new Set([403, 405, 501]);
export const SCHEDULER_HEARTBEAT_KEY = 'monitoring_scheduler';

export interface HttpCheckOutcome {
  status: CheckStatus;
  responseTime: number;
  httpStatusCode: number | null;
  errorMessage: string | null;
}

@Injectable()
export class MonitoringService {
  private readonly logger = new Logger(MonitoringService.name);

  // Prevents overlapping scheduled runs within a single Node.js process
  private isSchedulerRunning = false;

  // Prevents overlapping manual or scheduled checks for the same target within this process
  private readonly activeTargetIds = new Set<string>();

  constructor(
    @InjectRepository(MonitoredTarget)
    private readonly targetsRepository: Repository<MonitoredTarget>,
    @InjectRepository(SystemHeartbeat)
    private readonly heartbeatRepository: Repository<SystemHeartbeat>,
    private readonly targetsService: TargetsService,
    private readonly checksService: ChecksService,
    private readonly incidentsService: IncidentsService,
    private readonly ssrfService: SsrfService,
  ) {}

  /**
   * Manually triggers an immediate monitoring check for a target owned by the user.
   * Rejects overlapping checks for the same target with 409 Conflict.
   */
  async checkTargetNow(targetId: string, userId: string) {
    const target = await this.targetsService.findOneOwned(targetId, userId);

    const result = await this.executeCheckForTarget(target);
    if (!result) {
      throw new ConflictException(
        'A monitoring check is already in progress for this target',
      );
    }

    if (result.deletedMidCheck) {
      throw new NotFoundException(
        'Monitoring target was deleted while the check was in progress',
      );
    }

    return {
      targetId: target.id,
      check: result.check,
      incident: result.incident,
    };
  }

  /**
   * Automated monitoring job running every 1 minute on the backend (development/testing interval).
   * Checks all active targets independently in bounded batches so one failing
   * website never blocks or crashes checks for other websites.
   */
  @Cron('0 * * * * *')
  async runScheduledMonitoring(): Promise<{
    skipped: boolean;
    totalChecked: number;
    upCount: number;
    downCount: number;
  }> {
    if (this.isSchedulerRunning) {
      this.logger.warn(
        'Previous scheduled monitoring cycle is still running; skipping overlapping run.',
      );
      return { skipped: true, totalChecked: 0, upCount: 0, downCount: 0 };
    }

    this.isSchedulerRunning = true;
    const cycleStartMs = Date.now();
    let totalChecked = 0;
    let upCount = 0;
    let downCount = 0;

    try {
      const activeTargetRows = await this.targetsRepository.find({
        select: ['id'],
        where: { isActive: true },
        order: { createdAt: 'ASC' },
      });

      if (activeTargetRows.length === 0) {
        await this.recordSchedulerHeartbeat({
          success: true,
          targetsProcessed: 0,
          successfulChecks: 0,
          failedChecks: 0,
          durationMs: Date.now() - cycleStartMs,
          errorMessage: null,
        });
        return { skipped: false, totalChecked: 0, upCount: 0, downCount: 0 };
      }

      const targetIds = activeTargetRows.map((row) => row.id);
      this.logger.log(
        `Starting scheduled monitoring cycle for ${targetIds.length} active target(s).`,
      );

      for (let i = 0; i < targetIds.length; i += SCHEDULER_BATCH_SIZE) {
        const batchIds = targetIds.slice(i, i + SCHEDULER_BATCH_SIZE);

        // Re-fetch fresh target rows per batch so paused/edited/deleted targets are respected
        const freshBatch = await this.targetsRepository.find({
          where: { id: In(batchIds), isActive: true },
        });

        const settled = await Promise.allSettled(
          freshBatch.map((target) => this.executeCheckForTarget(target)),
        );

        for (const entry of settled) {
          if (
            entry.status === 'fulfilled' &&
            entry.value &&
            !entry.value.deletedMidCheck &&
            entry.value.check
          ) {
            totalChecked += 1;
            if (entry.value.check.status === CheckStatus.UP) {
              upCount += 1;
            } else {
              downCount += 1;
            }
          } else if (entry.status === 'rejected') {
            this.logger.error(
              `Unexpected monitoring error during scheduled batch: ${String(entry.reason)}`,
            );
          }
        }
      }

      this.logger.log(
        `Completed scheduled monitoring cycle: ${totalChecked} checked (${upCount} UP, ${downCount} DOWN).`,
      );

      await this.recordSchedulerHeartbeat({
        success: true,
        targetsProcessed: totalChecked,
        successfulChecks: upCount,
        failedChecks: downCount,
        durationMs: Date.now() - cycleStartMs,
        errorMessage: null,
      });

      return { skipped: false, totalChecked, upCount, downCount };
    } catch (error: any) {
      const errMsg = error?.message || String(error);
      this.logger.error(`Scheduled monitoring cycle failed: ${errMsg}`);
      await this.recordSchedulerHeartbeat({
        success: false,
        targetsProcessed: totalChecked,
        successfulChecks: upCount,
        failedChecks: downCount,
        durationMs: Date.now() - cycleStartMs,
        errorMessage: errMsg,
      });
      return { skipped: false, totalChecked, upCount, downCount };
    } finally {
      this.isSchedulerRunning = false;
    }
  }

  /**
   * Persists the outcome of an automated scheduled monitoring cycle in PostgreSQL.
   * Manual Check Now calls intentionally never invoke this method.
   */
  private async recordSchedulerHeartbeat(params: {
    success: boolean;
    targetsProcessed: number;
    successfulChecks: number;
    failedChecks: number;
    durationMs: number;
    errorMessage: string | null;
  }): Promise<void> {
    try {
      const now = new Date();
      const existing = await this.heartbeatRepository.findOne({
        where: { serviceKey: SCHEDULER_HEARTBEAT_KEY },
      });
      await this.heartbeatRepository.save({
        serviceKey: SCHEDULER_HEARTBEAT_KEY,
        lastRunAt: now,
        lastSuccessAt: params.success ? now : existing?.lastSuccessAt ?? null,
        lastStatus: params.success ? 'OK' : 'ERROR',
        targetsProcessed: params.targetsProcessed,
        successfulChecks: params.successfulChecks,
        failedChecks: params.failedChecks,
        lastDurationMs: params.durationMs,
        lastError: params.success ? null : params.errorMessage,
      });
    } catch (hbErr: any) {
      this.logger.warn(
        `Could not persist scheduler heartbeat: ${hbErr?.message || String(hbErr)}`,
      );
    }
  }

  /**
   * Executes one safe HTTP check for a target, stores the MonitoringCheck in PostgreSQL,
   * and updates the target's incident state.
   * Returns null if a check for this target is already in progress.
   */
  async executeCheckForTarget(target: MonitoredTarget): Promise<{
    check: MonitoringCheck | null;
    incident: Incident | null;
    deletedMidCheck?: boolean;
  } | null> {
    // Atomic check-and-lock inside executeCheckForTarget itself (no await between has and add)
    if (this.activeTargetIds.has(target.id)) {
      return null;
    }
    this.activeTargetIds.add(target.id);

    try {
      const outcome = await this.performSafeHttpCheck(target.url);

      let savedCheck: MonitoringCheck;
      try {
        savedCheck = await this.checksService.recordCheck({
          targetId: target.id,
          status: outcome.status,
          responseTime: outcome.responseTime,
          httpStatusCode: outcome.httpStatusCode,
          errorMessage: outcome.errorMessage,
          checkedAt: new Date(),
        });
      } catch (dbErr: any) {
        // PostgreSQL 23503 = foreign_key_violation (target deleted while HTTP check was running)
        if (dbErr?.code === '23503' || dbErr?.driverError?.code === '23503') {
          this.logger.warn(
            `Target ${target.id} was deleted while check was in flight; discarding check result.`,
          );
          return { check: null, incident: null, deletedMidCheck: true };
        }
        throw dbErr;
      }

      try {
        const incident = await this.incidentsService.handleCheckResult(
          target,
          savedCheck,
        );
        return { check: savedCheck, incident };
      } catch (dbErr: any) {
        if (dbErr?.code === '23503' || dbErr?.driverError?.code === '23503') {
          this.logger.warn(
            `Target ${target.id} was deleted during incident update; skipping incident save.`,
          );
          return { check: null, incident: null, deletedMidCheck: true };
        }
        throw dbErr;
      }
    } finally {
      this.activeTargetIds.delete(target.id);
    }
  }

  /**
   * Performs an SSRF-protected HTTP check with a single hard 10-second wall-clock
   * deadline across DNS, all redirect hops, and HEAD -> GET fallback.
   */
  async performSafeHttpCheck(
    url: string,
    deadlineMs: number = TOTAL_CHECK_DEADLINE_MS,
  ): Promise<HttpCheckOutcome> {
    const startTime = performance.now();
    const absoluteDeadline = Date.now() + deadlineMs;
    const abortController = new AbortController();

    const deadlineTimer = setTimeout(() => {
      abortController.abort();
    }, deadlineMs);

    try {
      const headResult = await this.sendRequestWithManualRedirects(
        url,
        'HEAD',
        startTime,
        absoluteDeadline,
        abortController.signal,
      );

      if (
        !abortController.signal.aborted &&
        headResult.httpStatusCode !== null &&
        HEAD_FALLBACK_STATUS_CODES.has(headResult.httpStatusCode) &&
        absoluteDeadline - Date.now() > 100
      ) {
        return await this.sendRequestWithManualRedirects(
          url,
          'GET',
          startTime,
          absoluteDeadline,
          abortController.signal,
        );
      }

      return headResult;
    } finally {
      clearTimeout(deadlineTimer);
    }
  }

  /**
   * Sends an HTTP(S) request while manually following up to MAX_REDIRECTS hops.
   * Every hop (including the initial URL and every redirect Location) is
   * validated via SsrfService, pinned to its resolved IP, bound by the shared
   * AbortController deadline, and sent with proxy: false.
   */
  private async sendRequestWithManualRedirects(
    startUrl: string,
    method: 'HEAD' | 'GET',
    startTime: number,
    absoluteDeadline: number,
    signal: AbortSignal,
  ): Promise<HttpCheckOutcome> {
    let currentUrl = startUrl;

    try {
      for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
        const remainingMs = absoluteDeadline - Date.now();
        if (signal.aborted || remainingMs <= 0) {
          return {
            status: CheckStatus.DOWN,
            responseTime: this.elapsedMs(startTime),
            httpStatusCode: null,
            errorMessage: 'Request timed out after 10 seconds',
          };
        }

        // Re-validate DNS and IP ranges before EVERY hop (initial + redirects)
        const validated = await this.ssrfService.validateAndResolve(currentUrl);
        const hopRemainingMs = absoluteDeadline - Date.now();
        if (signal.aborted || hopRemainingMs <= 0) {
          return {
            status: CheckStatus.DOWN,
            responseTime: this.elapsedMs(startTime),
            httpStatusCode: null,
            errorMessage: 'Request timed out after 10 seconds',
          };
        }

        const pinnedLookup = this.ssrfService.createPinnedLookup(
          validated.resolvedAddress,
          validated.family,
        );

        const httpAgent = new http.Agent({
          keepAlive: false,
          lookup: pinnedLookup as any,
        });
        const httpsAgent = new https.Agent({
          keepAlive: false,
          lookup: pinnedLookup as any,
        });

        try {
          const response = await axios.request({
            url: validated.normalizedUrl,
            method,
            timeout: Math.max(100, hopRemainingMs),
            signal,
            proxy: false, // Never allow HTTP_PROXY/HTTPS_PROXY to bypass DNS pinning
            maxRedirects: 0, // Disabled so every redirect hop is SSRF-validated
            maxBodyLength: MAX_REQUEST_BODY_BYTES,
            // Do not reject valid large pages on Content-Length header; body stream is discarded immediately
            maxContentLength: Infinity,
            responseType: 'stream',
            validateStatus: () => true,
            httpAgent,
            httpsAgent,
            headers: {
              'User-Agent': 'WebWatch-Monitor/1.0',
              Accept: '*/*',
            },
          });

          // Attach no-op error handler and immediately destroy response stream (0 bytes buffered)
          if (response.data && typeof response.data.on === 'function') {
            response.data.on('error', () => {});
          }
          if (response.data && typeof response.data.destroy === 'function') {
            response.data.destroy();
          }

          const statusCode = response.status;
          const rawLocation = response.headers?.location;
          const locationHeader = Array.isArray(rawLocation)
            ? rawLocation[0]
            : rawLocation;

          // Follow redirect manually only after SSRF validation on the next loop iteration
          if (REDIRECT_STATUS_CODES.has(statusCode) && locationHeader) {
            if (redirectCount === MAX_REDIRECTS) {
              return {
                status: CheckStatus.DOWN,
                responseTime: this.elapsedMs(startTime),
                httpStatusCode: statusCode,
                errorMessage: `Too many redirects (maximum ${MAX_REDIRECTS} allowed)`,
              };
            }

            try {
              currentUrl = new URL(
                String(locationHeader).trim(),
                validated.normalizedUrl,
              ).href;
            } catch {
              return {
                status: CheckStatus.DOWN,
                responseTime: this.elapsedMs(startTime),
                httpStatusCode: statusCode,
                errorMessage: 'Target returned an invalid redirect URL',
              };
            }
            continue;
          }

          const responseTime = this.elapsedMs(startTime);

          // 200-399 = UP, 400+ = DOWN
          if (statusCode >= 200 && statusCode <= 399) {
            return {
              status: CheckStatus.UP,
              responseTime,
              httpStatusCode: statusCode,
              errorMessage: null,
            };
          }

          const reason = response.statusText ? ` ${response.statusText}` : '';
          return {
            status: CheckStatus.DOWN,
            responseTime,
            httpStatusCode: statusCode,
            errorMessage: `HTTP ${statusCode}${reason}`.trim(),
          };
        } finally {
          httpAgent.destroy();
          httpsAgent.destroy();
        }
      }

      return {
        status: CheckStatus.DOWN,
        responseTime: this.elapsedMs(startTime),
        httpStatusCode: null,
        errorMessage: `Too many redirects (maximum ${MAX_REDIRECTS} allowed)`,
      };
    } catch (error: any) {
      if (signal.aborted) {
        return {
          status: CheckStatus.DOWN,
          responseTime: this.elapsedMs(startTime),
          httpStatusCode: null,
          errorMessage: 'Request timed out after 10 seconds',
        };
      }

      return {
        status: CheckStatus.DOWN,
        responseTime: this.elapsedMs(startTime),
        httpStatusCode: null,
        errorMessage: this.formatSafeErrorMessage(error),
      };
    }
  }

  private elapsedMs(startTime: number): number {
    return Math.max(1, Math.round(performance.now() - startTime));
  }

  private formatSafeErrorMessage(error: any): string {
    if (error instanceof BadRequestException) {
      const response = error.getResponse();
      if (typeof response === 'string') return `Blocked: ${response}`;
      if (typeof response === 'object' && response && 'message' in response) {
        return `Blocked: ${String((response as any).message)}`;
      }
      return 'Blocked by SSRF security policy';
    }

    const code = error?.code;
    if (
      code === 'ECONNABORTED' ||
      code === 'ETIMEDOUT' ||
      code === 'ERR_CANCELED' ||
      error?.name === 'AbortError' ||
      error?.name === 'CanceledError'
    ) {
      return 'Request timed out after 10 seconds';
    }
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      return 'DNS lookup failed for target hostname';
    }
    if (code === 'ECONNREFUSED') {
      return 'Connection refused by remote server';
    }
    if (code === 'ECONNRESET') {
      return 'Connection reset by remote server';
    }
    if (
      code === 'CERT_HAS_EXPIRED' ||
      code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
      code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
      code === 'ERR_TLS_CERT_ALTNAME_INVALID'
    ) {
      return `SSL/TLS certificate verification failed (${code})`;
    }
    if (code === 'ERR_FR_MAX_BODY_LENGTH_EXCEEDED' || code === 'ERR_BAD_RESPONSE') {
      return 'Response exceeded safety limits';
    }

    return error?.message
      ? String(error.message).slice(0, 240)
      : 'Monitoring request failed';
  }
}
