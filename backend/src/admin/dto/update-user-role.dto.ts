import { IsEnum } from 'class-validator';
import { UserRole } from '../../users/entities/user.entity';

export class UpdateUserRoleDto {
  @IsEnum(UserRole, { message: 'role must be either USER or ADMIN' })
  role: UserRole;
}
