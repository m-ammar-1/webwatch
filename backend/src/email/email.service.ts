import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import axios from 'axios';
import * as nodemailer from 'nodemailer';
import { SystemHeartbeat } from '../monitoring/entities/system-heartbeat.entity';

export const EMAIL_HEARTBEAT_KEY = 'email_service';
const DEFAULT_BREVO_API_BASE = 'https://api.brevo.com/v3';

export interface SendOtpEmailParams {
  to: string;
  name: string;
  otp: string;
  expiresInMinutes: number;
}

export interface SendIncidentEmailParams {
  to: string;
  name: string;
  targetName: string;
  targetUrl: string;
  type: 'DOWN' | 'RECOVERY';
  description: string;
  occurredAt: Date;
  resolvedAt?: Date | null;
  httpStatusCode?: number | null;
}

/**
 * Dedicated SMTP email delivery service powered by Nodemailer.
 * Handles email verification OTPs, password reset OTPs, and incident alerts.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private lastVerifyCache: {
    checkedAt: Date;
    configured: boolean;
    status: 'OPERATIONAL' | 'UNCONFIGURED' | 'UNAVAILABLE';
    error: string | null;
    responseTimeMs: number | null;
  } | null = null;

  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(SystemHeartbeat)
    private readonly heartbeatRepository: Repository<SystemHeartbeat>,
  ) {}

  /**
   * Verifies active email provider configuration and actual connectivity:
   * - provider='brevo': HTTPS GET /v3/account with api-key header
   * - provider='smtp' (default): Nodemailer transporter.verify()
   * Never sends test emails. Cached for 30 seconds.
   */
  async checkHealth(forceRefresh = false): Promise<{
    provider: 'smtp' | 'brevo';
    configured: boolean;
    status: 'OPERATIONAL' | 'UNCONFIGURED' | 'UNAVAILABLE';
    responseTimeMs: number | null;
    checkedAt: string;
    lastSuccessAt: string | null;
    lastError: string | null;
  }> {
    const provider = this.getProvider();
    const heartbeat = await this.heartbeatRepository
      .findOne({ where: { serviceKey: EMAIL_HEARTBEAT_KEY } })
      .catch(() => null);

    const now = Date.now();
    if (
      !forceRefresh &&
      this.lastVerifyCache &&
      now - this.lastVerifyCache.checkedAt.getTime() < 30_000
    ) {
      return {
        provider,
        configured: this.lastVerifyCache.configured,
        status: this.lastVerifyCache.status,
        responseTimeMs: this.lastVerifyCache.responseTimeMs,
        checkedAt: this.lastVerifyCache.checkedAt.toISOString(),
        lastSuccessAt: heartbeat?.lastSuccessAt
          ? heartbeat.lastSuccessAt.toISOString()
          : null,
        lastError: this.lastVerifyCache.error || heartbeat?.lastError || null,
      };
    }

    if (provider === 'brevo') {
      return this.checkBrevoHealth(heartbeat);
    }

    const rawConfig = this.readSmtpConfig();
    if (!rawConfig) {
      const result = {
        checkedAt: new Date(),
        configured: false,
        status: 'UNCONFIGURED' as const,
        error:
          'SMTP environment variables (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM) are not configured.',
        responseTimeMs: null,
      };
      this.lastVerifyCache = result;
      return {
        provider,
        configured: false,
        status: 'UNCONFIGURED',
        responseTimeMs: null,
        checkedAt: result.checkedAt.toISOString(),
        lastSuccessAt: heartbeat?.lastSuccessAt
          ? heartbeat.lastSuccessAt.toISOString()
          : null,
        lastError: result.error,
      };
    }

    const start = Date.now();
    const transporter = nodemailer.createTransport({
      host: rawConfig.host,
      port: rawConfig.port,
      secure: rawConfig.secure,
      auth: { user: rawConfig.user, pass: rawConfig.pass },
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 6_000,
    });

    try {
      await transporter.verify();
      const responseTimeMs = Date.now() - start;
      const result = {
        checkedAt: new Date(),
        configured: true,
        status: 'OPERATIONAL' as const,
        error: null,
        responseTimeMs,
      };
      this.lastVerifyCache = result;
      return {
        provider,
        configured: true,
        status: 'OPERATIONAL',
        responseTimeMs,
        checkedAt: result.checkedAt.toISOString(),
        lastSuccessAt: heartbeat?.lastSuccessAt
          ? heartbeat.lastSuccessAt.toISOString()
          : null,
        lastError: heartbeat?.lastError || null,
      };
    } catch (err) {
      const responseTimeMs = Date.now() - start;
      const safeMsg =
        err instanceof Error ? err.message : 'SMTP verification failed';
      const result = {
        checkedAt: new Date(),
        configured: true,
        status: 'UNAVAILABLE' as const,
        error: safeMsg,
        responseTimeMs,
      };
      this.lastVerifyCache = result;
      return {
        provider,
        configured: true,
        status: 'UNAVAILABLE',
        responseTimeMs,
        checkedAt: result.checkedAt.toISOString(),
        lastSuccessAt: heartbeat?.lastSuccessAt
          ? heartbeat.lastSuccessAt.toISOString()
          : null,
        lastError: safeMsg,
      };
    } finally {
      transporter.close();
    }
  }

  private async checkBrevoHealth(heartbeat: SystemHeartbeat | null): Promise<{
    provider: 'brevo';
    configured: boolean;
    status: 'OPERATIONAL' | 'UNCONFIGURED' | 'UNAVAILABLE';
    responseTimeMs: number | null;
    checkedAt: string;
    lastSuccessAt: string | null;
    lastError: string | null;
  }> {
    const brevo = this.readBrevoConfig();
    if (!brevo) {
      const result = {
        checkedAt: new Date(),
        configured: false,
        status: 'UNCONFIGURED' as const,
        error:
          'Brevo HTTPS API is not configured. Set BREVO_API_KEY and EMAIL_FROM_EMAIL (or SMTP_FROM).',
        responseTimeMs: null,
      };
      this.lastVerifyCache = result;
      return {
        provider: 'brevo',
        configured: false,
        status: 'UNCONFIGURED',
        responseTimeMs: null,
        checkedAt: result.checkedAt.toISOString(),
        lastSuccessAt: heartbeat?.lastSuccessAt
          ? heartbeat.lastSuccessAt.toISOString()
          : null,
        lastError: result.error,
      };
    }

    const start = Date.now();
    try {
      await axios.get(`${brevo.apiBase}/account`, {
        headers: {
          'api-key': brevo.apiKey,
          Accept: 'application/json',
        },
        timeout: 6_000,
      });
      const responseTimeMs = Date.now() - start;
      const result = {
        checkedAt: new Date(),
        configured: true,
        status: 'OPERATIONAL' as const,
        error: null,
        responseTimeMs,
      };
      this.lastVerifyCache = result;
      return {
        provider: 'brevo',
        configured: true,
        status: 'OPERATIONAL',
        responseTimeMs,
        checkedAt: result.checkedAt.toISOString(),
        lastSuccessAt: heartbeat?.lastSuccessAt
          ? heartbeat.lastSuccessAt.toISOString()
          : null,
        lastError: heartbeat?.lastError || null,
      };
    } catch (err: any) {
      const responseTimeMs = Date.now() - start;
      const safeMsg =
        err?.response?.data?.message ||
        (err instanceof Error ? err.message : 'Brevo API connectivity failed');
      const result = {
        checkedAt: new Date(),
        configured: true,
        status: 'UNAVAILABLE' as const,
        error: safeMsg,
        responseTimeMs,
      };
      this.lastVerifyCache = result;
      return {
        provider: 'brevo',
        configured: true,
        status: 'UNAVAILABLE',
        responseTimeMs,
        checkedAt: result.checkedAt.toISOString(),
        lastSuccessAt: heartbeat?.lastSuccessAt
          ? heartbeat.lastSuccessAt.toISOString()
          : null,
        lastError: safeMsg,
      };
    }
  }

  /**
   * Sends a 6-digit email verification OTP using configured SMTP settings.
   */
  async sendOtpVerificationEmail(params: SendOtpEmailParams): Promise<void> {
    await this.sendMail({
      to: params.to,
      subject: 'Verify your WebWatch email address',
      text: this.buildOtpEmailText(params, 'verify'),
      html: this.buildOtpEmailHtml(params, 'verify'),
    });
  }

  /**
   * Sends a 6-digit password reset OTP using configured SMTP settings.
   */
  async sendPasswordResetOtpEmail(params: SendOtpEmailParams): Promise<void> {
    await this.sendMail({
      to: params.to,
      subject: 'Reset your WebWatch password',
      text: this.buildOtpEmailText(params, 'reset'),
      html: this.buildOtpEmailHtml(params, 'reset'),
    });
  }

  /**
   * Sends a monitoring incident downtime or recovery notification email.
   */
  async sendIncidentNotificationEmail(
    params: SendIncidentEmailParams,
  ): Promise<void> {
    const isDown = params.type === 'DOWN';
    const subject = isDown
      ? `[WebWatch Alert] ${params.targetName} is DOWN`
      : `[WebWatch Recovered] ${params.targetName} is back UP`;

    await this.sendMail({
      to: params.to,
      subject,
      text: this.buildIncidentEmailText(params),
      html: this.buildIncidentEmailHtml(params),
    });
  }

  private async sendMail(options: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<void> {
    if (this.getProvider() === 'brevo') {
      await this.sendViaBrevoApi(options);
      return;
    }

    const config = this.getValidatedSmtpConfig();

    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: {
        user: config.user,
        pass: config.pass,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

    try {
      await transporter.sendMail({
        from: config.from,
        to: options.to,
        subject: options.subject,
        text: options.text,
        html: options.html,
      });
      await this.recordDeliveryHeartbeat(true, null);
    } catch (error) {
      const safeErrorMessage =
        error instanceof Error ? error.message : 'Unknown SMTP error';
      this.logger.error(
        `Failed to send email via SMTP (${config.host}:${config.port}): ${safeErrorMessage}`,
      );
      await this.recordDeliveryHeartbeat(false, safeErrorMessage);
      throw new ServiceUnavailableException(
        'Unable to send email right now. Please check SMTP configuration or try again later.',
      );
    } finally {
      transporter.close();
    }
  }

  private async sendViaBrevoApi(options: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<void> {
    const brevo = this.readBrevoConfig();
    if (!brevo) {
      this.logger.warn(
        'Brevo HTTPS email API is not configured. Set BREVO_API_KEY and EMAIL_FROM_EMAIL (or SMTP_FROM).',
      );
      throw new ServiceUnavailableException(
        'Email delivery service is not configured. Please configure BREVO_API_KEY and sender email.',
      );
    }

    try {
      await axios.post(
        `${brevo.apiBase}/smtp/email`,
        {
          sender: { name: brevo.fromName, email: brevo.fromEmail },
          to: [{ email: options.to }],
          subject: options.subject,
          htmlContent: options.html,
          textContent: options.text,
        },
        {
          headers: {
            'api-key': brevo.apiKey,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          timeout: 10_000,
        },
      );
      await this.recordDeliveryHeartbeat(true, null);
    } catch (error: any) {
      const safeErrorMessage =
        error?.response?.data?.message ||
        (error instanceof Error ? error.message : 'Unknown Brevo API error');
      this.logger.error(`Failed to send email via Brevo HTTPS API: ${safeErrorMessage}`);
      await this.recordDeliveryHeartbeat(false, safeErrorMessage);
      throw new ServiceUnavailableException(
        'Unable to send email right now. Please check email provider configuration or try again later.',
      );
    }
  }

  private getProvider(): 'smtp' | 'brevo' {
    const raw =
      this.configService.get<string>('EMAIL_PROVIDER')?.trim().toLowerCase() ||
      'smtp';
    return raw === 'brevo' ? 'brevo' : 'smtp';
  }

  private readBrevoConfig(): {
    apiKey: string;
    fromEmail: string;
    fromName: string;
    apiBase: string;
  } | null {
    const apiKey = this.configService.get<string>('BREVO_API_KEY')?.trim() || '';
    const explicitEmail =
      this.configService.get<string>('EMAIL_FROM_EMAIL')?.trim() || '';
    const explicitName =
      this.configService.get<string>('EMAIL_FROM_NAME')?.trim() || '';
    const smtpFrom = this.configService.get<string>('SMTP_FROM')?.trim() || '';

    let fromEmail = explicitEmail;
    let fromName = explicitName || 'WebWatch';

    if (!fromEmail && smtpFrom) {
      const match = smtpFrom.match(/^(.*?)\s*<([^>]+)>$/);
      if (match) {
        fromName = match[1].replace(/^"|"$/g, '').trim() || 'WebWatch';
        fromEmail = match[2].trim();
      } else {
        fromEmail = smtpFrom;
      }
    }

    if (!apiKey || !fromEmail) {
      return null;
    }

    const apiBase = (
      this.configService.get<string>('BREVO_API_BASE_URL')?.trim() ||
      DEFAULT_BREVO_API_BASE
    ).replace(/\/+$/, '');

    return { apiKey, fromEmail, fromName, apiBase };
  }

  private async recordDeliveryHeartbeat(
    success: boolean,
    errorMessage: string | null,
  ): Promise<void> {
    try {
      const now = new Date();
      const existing = await this.heartbeatRepository.findOne({
        where: { serviceKey: EMAIL_HEARTBEAT_KEY },
      });
      await this.heartbeatRepository.save({
        serviceKey: EMAIL_HEARTBEAT_KEY,
        lastRunAt: now,
        lastSuccessAt: success ? now : existing?.lastSuccessAt ?? null,
        lastStatus: success ? 'OK' : 'ERROR',
        targetsProcessed: (existing?.targetsProcessed ?? 0) + 1,
        successfulChecks: (existing?.successfulChecks ?? 0) + (success ? 1 : 0),
        failedChecks: (existing?.failedChecks ?? 0) + (success ? 0 : 1),
        lastDurationMs: null,
        lastError: success ? null : errorMessage,
      });
    } catch {
      // Heartbeat persistence must never break email flow
    }
  }

  private readSmtpConfig(): {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  } | null {
    const host = this.configService.get<string>('SMTP_HOST')?.trim() || '';
    const portRaw = this.configService.get<string>('SMTP_PORT')?.trim() || '';
    const secureRaw =
      this.configService.get<string>('SMTP_SECURE')?.trim().toLowerCase() ||
      'false';
    const user = this.configService.get<string>('SMTP_USER')?.trim() || '';
    const pass = this.configService.get<string>('SMTP_PASSWORD') || '';
    const from =
      this.configService.get<string>('SMTP_FROM')?.trim() || user;

    const port = Number.parseInt(portRaw, 10);
    if (!host || !Number.isInteger(port) || port <= 0 || !user || !pass || !from) {
      return null;
    }

    const secure = secureRaw === 'true' || secureRaw === '1';
    return { host, port, secure, user, pass, from };
  }

  private getValidatedSmtpConfig() {
    const config = this.readSmtpConfig();
    if (!config) {
      this.logger.warn(
        'SMTP is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM in backend/.env.',
      );
      throw new ServiceUnavailableException(
        'Email delivery service is not configured. Please configure SMTP settings in backend/.env.',
      );
    }
    return config;
  }

  private buildOtpEmailText(
    { name, otp, expiresInMinutes }: SendOtpEmailParams,
    kind: 'verify' | 'reset',
  ): string {
    const isReset = kind === 'reset';
    return [
      `Hi ${name},`,
      '',
      isReset
        ? 'We received a request to reset your WebWatch account password.'
        : 'Welcome to WebWatch — Website & API Monitoring System.',
      '',
      isReset
        ? `Your 6-digit password reset code is: ${otp}`
        : `Your 6-digit email verification code is: ${otp}`,
      '',
      `This code will expire in ${expiresInMinutes} minutes and can only be used once.`,
      '',
      isReset
        ? 'Security notice: If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.'
        : 'Security notice: If you did not create a WebWatch account, you can safely ignore this email. Your email address will not be verified without entering this code.',
      '',
      '— WebWatch Security Team',
    ].join('\n');
  }

  private buildOtpEmailHtml(
    { name, otp, expiresInMinutes }: SendOtpEmailParams,
    kind: 'verify' | 'reset',
  ): string {
    const safeName = this.escapeHtml(name);
    const spacedOtp = otp.split('').join(' ');
    const isReset = kind === 'reset';
    const badge = isReset ? 'PASSWORD RESET' : 'EMAIL VERIFICATION';
    const heading = isReset
      ? 'Reset your password.'
      : 'Verify your email address.';
    const intro = isReset
      ? `Hi ${safeName}, use the 6-digit code below to reset your WebWatch account password.`
      : `Hi ${safeName}, use the 6-digit verification code below to activate your WebWatch monitoring workspace.`;
    const warning = isReset
      ? 'If you did not request a password reset, you can safely ignore this email. Your password will not be changed without entering this code.'
      : 'If you did not sign up for WebWatch, you can safely ignore this email. Never share this verification code with anyone.';

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${heading}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f5f5f5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#111111;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f5f5f5;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #e5e5e5;">
            <tr>
              <td style="background-color:#141414;padding:24px 32px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="font-size:18px;font-weight:700;letter-spacing:-0.03em;color:#ffffff;">
                      WEBWATCH
                    </td>
                    <td align="right" style="font-size:11px;font-family:Consolas,Menlo,monospace;color:#fe4701;letter-spacing:0.08em;text-transform:uppercase;">
                      ${badge}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 12px 0;font-size:24px;font-weight:600;letter-spacing:-0.04em;color:#111111;">
                  ${heading}
                </p>
                <p style="margin:0 0 24px 0;font-size:15px;line-height:1.55;color:#525252;">
                  ${intro}
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px 0;">
                  <tr>
                    <td align="center" style="background-color:#f3f2f2;border:1px solid #e0e0e0;border-radius:16px;padding:22px 16px;">
                      <div style="font-family:Consolas,Menlo,Monaco,monospace;font-size:32px;font-weight:700;letter-spacing:0.18em;color:#111111;">
                        ${spacedOtp}
                      </div>
                      <div style="margin-top:8px;font-size:12px;color:#686868;">
                        Expires in <strong>${expiresInMinutes} minutes</strong> · Single-use code
                      </div>
                    </td>
                  </tr>
                </table>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #ececec;padding-top:18px;">
                  <tr>
                    <td style="padding-top:16px;font-size:13px;line-height:1.5;color:#686868;">
                      <strong style="color:#111111;">Did not request this?</strong> ${warning}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="background-color:#fe4701;padding:12px 32px;font-family:Consolas,Menlo,monospace;font-size:11px;color:#ffffff;letter-spacing:0.06em;text-transform:uppercase;">
                WEBWATCH · WEBSITE &amp; API MONITORING SYSTEM
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  }

  private buildIncidentEmailText(params: SendIncidentEmailParams): string {
    const isDown = params.type === 'DOWN';
    return [
      `Hi ${params.name},`,
      '',
      isDown
        ? `DOWNTIME ALERT: "${params.targetName}" (${params.targetUrl}) is currently DOWN.`
        : `RECOVERY NOTICE: "${params.targetName}" (${params.targetUrl}) is back UP and operational.`,
      '',
      `Details: ${params.description}`,
      params.httpStatusCode ? `HTTP Status: ${params.httpStatusCode}` : '',
      `Started At (UTC): ${params.occurredAt.toISOString()}`,
      params.resolvedAt
        ? `Resolved At (UTC): ${params.resolvedAt.toISOString()}`
        : '',
      '',
      'You can manage email alert preferences anytime on your WebWatch Settings page.',
      '— WebWatch Monitoring Engine',
    ]
      .filter(Boolean)
      .join('\n');
  }

  private buildIncidentEmailHtml(params: SendIncidentEmailParams): string {
    const isDown = params.type === 'DOWN';
    const safeName = this.escapeHtml(params.name);
    const safeTarget = this.escapeHtml(params.targetName);
    const safeUrl = this.escapeHtml(params.targetUrl);
    const safeDesc = this.escapeHtml(params.description);
    const accent = isDown ? '#e91923' : '#16a34a';
    const badge = isDown ? 'INCIDENT OPENED · DOWN' : 'INCIDENT RESOLVED · UP';
    const heading = isDown
      ? `${safeTarget} is currently down.`
      : `${safeTarget} has recovered.`;

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${heading}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f5f5f5;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;color:#111111;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f5f5f5;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background-color:#ffffff;border-radius:24px;overflow:hidden;border:1px solid #e5e5e5;">
            <tr>
              <td style="background-color:#141414;padding:24px 32px;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="font-size:18px;font-weight:700;letter-spacing:-0.03em;color:#ffffff;">
                      WEBWATCH
                    </td>
                    <td align="right" style="font-size:11px;font-family:Consolas,Menlo,monospace;color:${accent};letter-spacing:0.08em;text-transform:uppercase;">
                      ${badge}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <p style="margin:0 0 10px 0;font-size:24px;font-weight:600;letter-spacing:-0.04em;color:#111111;">
                  ${heading}
                </p>
                <p style="margin:0 0 20px 0;font-size:14px;line-height:1.55;color:#525252;">
                  Hi ${safeName}, WebWatch detected a status transition on your monitored endpoint.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f3f2f2;border:1px solid #e0e0e0;border-radius:16px;padding:18px 20px;margin-bottom:20px;font-size:13px;">
                  <tr><td style="padding:4px 0;color:#686868;">Target</td><td style="padding:4px 0;font-weight:600;color:#111111;" align="right">${safeTarget}</td></tr>
                  <tr><td style="padding:4px 0;color:#686868;">Endpoint</td><td style="padding:4px 0;font-family:Consolas,monospace;color:#111111;" align="right">${safeUrl}</td></tr>
                  <tr><td style="padding:4px 0;color:#686868;">Details</td><td style="padding:4px 0;color:#111111;" align="right">${safeDesc}</td></tr>
                  <tr><td style="padding:4px 0;color:#686868;">Started (UTC)</td><td style="padding:4px 0;font-family:Consolas,monospace;color:#111111;" align="right">${params.occurredAt.toISOString()}</td></tr>
                  ${
                    params.resolvedAt
                      ? `<tr><td style="padding:4px 0;color:#686868;">Resolved (UTC)</td><td style="padding:4px 0;font-family:Consolas,monospace;color:#16a34a;font-weight:600;" align="right">${params.resolvedAt.toISOString()}</td></tr>`
                      : ''
                  }
                </table>
                <p style="margin:0;font-size:12px;color:#686868;">
                  You can toggle email incident alerts anytime from your WebWatch Settings page.
                </p>
              </td>
            </tr>
            <tr>
              <td style="background-color:${accent};padding:12px 32px;font-family:Consolas,Menlo,monospace;font-size:11px;color:#ffffff;letter-spacing:0.06em;text-transform:uppercase;">
                WEBWATCH · AUTOMATED INCIDENT NOTIFICATION
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
