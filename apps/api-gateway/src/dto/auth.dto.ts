import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'Ananya Verma' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: 'ananya@example.com' })
  @IsEmail()
  @MaxLength(191)
  email: string;

  @ApiProperty({ example: 'StrongPass@123', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}

export class LoginDto {
  @ApiProperty({ example: 'admin@lokshala.local' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'ChangeMe@12345' })
  @IsString()
  @MinLength(1)
  password: string;
}

export class RefreshTokenDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  refreshToken: string;
}

export class ExchangeOAuthCodeDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  code: string;
}

export class ForgotPasswordDto {
  @ApiProperty({ example: 'ananya@example.com' })
  @IsEmail()
  email: string;
}

export class ResetPasswordDto {
  @ApiProperty({ example: 'ananya@example.com' })
  @IsEmail()
  email: string;

  @ApiProperty()
  @IsString()
  @MinLength(10)
  token: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password: string;
}

export class VerifyEmailDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  token: string;
}

export class UpdateProfileDto {
  @ApiProperty({ example: 'Ananya Verma' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  avatarUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  payoutDetails?: string;
}

export class UpdatePasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  currentPassword: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword: string;
}

export class IssueApiTokenDto {
  @ApiProperty({ example: 'Zapier Sync' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({
    example: ['learning:read', 'learning:write'],
    enum: ['*', 'learning:read', 'learning:write', 'admin:read', 'admin:write'],
    isArray: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  abilities?: string[];

  @ApiPropertyOptional({ example: '2027-01-01T00:00:00.000Z' })
  @IsOptional()
  @IsString()
  expiresAt?: string;
}

export class ProgrammaticTokenLoginDto extends LoginDto {
  @ApiProperty({ example: 'CRM Integration' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  deviceName: string;

  @ApiPropertyOptional({ example: ['learning:read'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  abilities?: string[];
}
