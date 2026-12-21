import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateTargetDto {
  @IsString()
  @IsNotEmpty({ message: 'Target name is required' })
  @MinLength(2, { message: 'Target name must be at least 2 characters long' })
  @MaxLength(150, { message: 'Target name must be at most 150 characters long' })
  name: string;

  @IsString()
  @IsNotEmpty({ message: 'Target URL is required' })
  @MaxLength(2048, { message: 'Target URL is too long' })
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'Description must be at most 1000 characters long' })
  description?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(3, { message: 'Public slug must be at least 3 characters long' })
  @MaxLength(120, { message: 'Public slug must be at most 120 characters long' })
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Public slug may only contain lowercase letters, numbers, and hyphens',
  })
  publicSlug?: string;
}
