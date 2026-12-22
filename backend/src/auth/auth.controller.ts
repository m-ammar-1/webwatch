import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { ResendOtpDto } from './dto/resend-otp.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateNotificationsDto } from './dto/update-notifications.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { SafeUser } from '../users/users.service';
import { AUTH_COOKIE_NAME } from './strategies/jwt.strategy';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('register')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async register(@Body() dto: RegisterDto) {
    const { user, requiresEmailVerification, resendCooldownSeconds } =
      await this.authService.register(dto);

    // Do NOT set an authentication cookie until the user verifies their email OTP
    return {
      message:
        'Registration successful. Please check your email for the 6-digit verification code.',
      requiresEmailVerification,
      resendCooldownSeconds,
      user,
    };
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto);
  }

  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  async resendOtp(@Body() dto: ResendOtpDto) {
    return this.authService.resendOtp(dto);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  async resetPassword(
    @Body() dto: ResetPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.resetPassword(dto);
    // Clear any existing session cookie on the current browser as well
    res.clearCookie(AUTH_COOKIE_NAME, this.getCookieClearOptions());
    return result;
  }

  @Patch('notifications')
  @UseGuards(JwtAuthGuard)
  async updateNotifications(
    @CurrentUser() user: SafeUser,
    @Body() dto: UpdateNotificationsDto,
  ) {
    return this.authService.updateNotificationPreference(
      user.id,
      dto.emailNotificationsEnabled,
    );
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { user, token } = await this.authService.login(dto);
    this.setAuthCookie(res, token);
    return {
      message: 'Login successful',
      user,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(AUTH_COOKIE_NAME, this.getCookieClearOptions());
    return {
      message: 'Logged out successfully',
    };
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  getProfile(@CurrentUser() user: SafeUser) {
    return { user };
  }

  /**
   * Stores the JWT inside an HttpOnly cookie so frontend JavaScript cannot read it
   * (protecting the token from XSS attacks).
   * - Production (HTTPS cross-domain, e.g. Railway frontend <-> Railway backend):
   *   httpOnly: true, secure: true, sameSite: 'none', path: '/'
   * - Local development (http://localhost):
   *   httpOnly: true, secure: false, sameSite: 'lax', path: '/'
   */
  private setAuthCookie(res: Response, token: string): void {
    res.cookie(AUTH_COOKIE_NAME, token, {
      ...this.getBaseCookieOptions(),
      maxAge: SEVEN_DAYS_MS,
    });
  }

  private getCookieClearOptions() {
    return this.getBaseCookieOptions();
  }

  private getBaseCookieOptions(): {
    httpOnly: true;
    secure: boolean;
    sameSite: 'lax' | 'strict' | 'none';
    path: '/';
  } {
    const isProd = this.isProduction();
    const sameSite = this.getCookieSameSite(isProd);
    return {
      httpOnly: true,
      secure: isProd || sameSite === 'none',
      sameSite,
      path: '/',
    };
  }

  private getCookieSameSite(isProd: boolean): 'lax' | 'strict' | 'none' {
    const configured = this.configService
      .get<string>('COOKIE_SAME_SITE')
      ?.trim()
      .toLowerCase();
    if (configured === 'none' || configured === 'strict' || configured === 'lax') {
      return configured;
    }
    return isProd ? 'none' : 'lax';
  }

  private isProduction(): boolean {
    return (
      this.configService.get<string>('NODE_ENV') === 'production' ||
      Boolean(this.configService.get<string>('RAILWAY_ENVIRONMENT'))
    );
  }
}
