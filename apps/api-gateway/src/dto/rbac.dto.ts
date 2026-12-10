import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateRoleDto {
  @ApiProperty({ example: 'Content Reviewer' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ example: 'content-reviewer' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  slug?: string;

  @ApiPropertyOptional({ example: 'Reviews courses, lessons, and student submissions.' })
  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @ApiProperty({ example: ['studio.access', 'assignments.grade', 'quizzes.grade'] })
  @IsArray()
  @IsString({ each: true })
  permissions: string[];
}

export class UpdateRoleDto {
  @ApiProperty({ example: 'Senior Content Reviewer' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  description?: string;

  @ApiProperty({ example: ['studio.access', 'assignments.grade'] })
  @IsArray()
  @IsString({ each: true })
  permissions: string[];
}

export class AssignUserRolesDto {
  @ApiProperty({ example: 'instructor' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  primaryRoleSlug: string;

  @ApiPropertyOptional({ example: ['content-reviewer'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  additionalRoleSlugs?: string[];
}

export class UpdateUserPermissionsDto {
  @ApiProperty({ example: ['statistics.view', 'coupons.manage'] })
  @IsArray()
  @IsString({ each: true })
  permissions: string[];
}
