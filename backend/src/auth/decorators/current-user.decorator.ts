import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { SafeUser } from '../../users/users.service';

/**
 * Custom parameter decorator to retrieve the authenticated user attached by JwtAuthGuard.
 * Example: getProfile(@CurrentUser() user: SafeUser)
 */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): SafeUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
