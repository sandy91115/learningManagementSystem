import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class UpsertTaxonomyDto {
  @ApiProperty({ example: 'Backend Engineering' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ example: 'backend-engineering' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  slug?: string;
}

export class UpsertSectionDto {
  @ApiProperty({ example: 'Module 1: Architecture Foundations' })
  @IsString()
  @MinLength(1)
  @MaxLength(180)
  title: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class AttachItemIdDto {
  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(1)
  id: number;
}

export class UpsertCollectionDto {
  @ApiProperty({ example: 'TypeScript Starter Kit' })
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name: string;

  @ApiPropertyOptional({ example: 'Reusable onboarding lessons and quizzes.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export class AddCollectionItemDto {
  @ApiProperty({ enum: ['lesson', 'quiz', 'question'] })
  @IsIn(['lesson', 'quiz', 'question'])
  itemType: 'lesson' | 'quiz' | 'question';

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  itemId: number;
}

export class DeployCollectionDto {
  @ApiProperty({ example: 1 })
  @IsInt()
  @Min(1)
  courseId: number;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  sectionId?: number | null;

  @ApiPropertyOptional({ example: 'Bonus Starter Module' })
  @IsOptional()
  @IsString()
  @MaxLength(180)
  newSectionTitle?: string;
}

export class GenerateOutlineDto {
  @ApiProperty({ example: 'NestJS Microservices with gRPC and RabbitMQ' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  topic: string;

  @ApiPropertyOptional({ enum: ['beginner', 'intermediate', 'advanced'], default: 'beginner' })
  @IsOptional()
  @IsIn(['beginner', 'intermediate', 'advanced'])
  level?: string;

  @ApiPropertyOptional({ default: 4, minimum: 2, maximum: 8 })
  @IsOptional()
  @IsInt()
  @Min(2)
  @Max(8)
  modules?: number;

  @ApiPropertyOptional({ example: 'Full-stack TypeScript developers' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  audience?: string;
}

export class GenerateLessonDto {
  @ApiProperty({ example: 'Designing Idempotent RabbitMQ Consumers' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Handle duplicate events, configure DLQs, use ack/nack cleanly' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  objectives?: string;

  @ApiPropertyOptional({ example: 'practical', default: 'practical' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  tone?: string;
}

export class GenerateQuizDto {
  @ApiProperty({ example: 'Redis Caching & Rate Limiting' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  topic: string;

  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 15 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(15)
  count?: number;

  @ApiPropertyOptional({ enum: ['beginner', 'intermediate', 'advanced'], default: 'intermediate' })
  @IsOptional()
  @IsIn(['beginner', 'intermediate', 'advanced'])
  difficulty?: string;
}
