import { IsBoolean } from 'class-validator';

export class UpdateNotificationsDto {
  @IsBoolean({ message: 'emailNotificationsEnabled must be a boolean' })
  emailNotificationsEnabled: boolean;
}
