import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { UsersService, SafeUser } from '../../users/users.service';

export const AUTH_COOKIE_NAME = 'webwatch_token';

interface JwtPayload {
  sub: string;
  email: string;
  role?: string;
  tokenVersion?: number;
}

/**
 * Extracts the JWT first from the HttpOnly cookie (browser sessions),
 * with a fallback to the Authorization Bearer header for API tools.
 */
function extractJwtFromCookieOrHeader(req: Request): string | null {
  if (req?.cookies && typeof req.cookies[AUTH_COOKIE_NAME] === 'string') {
    return req.cookies[AUTH_COOKIE_NAME];
  }
  return ExtractJwt.fromAuthHeaderAsBearerToken()(req);
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly usersService: UsersService,
  ) {
    super({
      jwtFromRequest: extractJwtFromCookieOrHeader,
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  /**
   * Runs after Passport verifies the JWT signature and expiration.
   * Ensures the user still exists and has verified their email address.
   */
  async validate(payload: JwtPayload): Promise<SafeUser> {
    const user = await this.usersService.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User session is no longer valid');
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Account has been deactivated');
    }
    if (!user.emailVerified) {
      throw new UnauthorizedException('Please verify your email address to continue');
    }
    const currentVersion = user.tokenVersion ?? 0;
    const payloadVersion = payload.tokenVersion ?? 0;
    if (payloadVersion !== currentVersion) {
      throw new UnauthorizedException('Session has been invalidated. Please sign in again.');
    }
    return this.usersService.toSafeUser(user);
  }
}
