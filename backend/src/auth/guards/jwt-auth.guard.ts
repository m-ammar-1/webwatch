import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Protects routes by requiring a valid JWT in the HttpOnly cookie (or Bearer header).
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
