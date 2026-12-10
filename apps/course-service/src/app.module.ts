import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import {
  COMMON_TOKENS,
  RabbitMqEventBusAdapter,
  RedisCacheAdapter,
} from '@lokshala/common';
import { LMS_EVENTS_EXCHANGE } from '@lokshala/contracts';
import { CourseGrpcController } from './course.grpc.controller';
import { COURSE_TOKENS } from './course.tokens';
import type { AiRuntimeConfig } from './domain/ports';
import { DomainEventsSubscriber } from './events.subscriber';
import { DomainRpcExceptionFilter } from './filters/domain-rpc-exception.filter';
import { HealthController } from './health.controller';
import { HeuristicAiProvider } from './infrastructure/ai/heuristic-ai.provider';
import { OpenAiCompatibleAiProvider } from './infrastructure/ai/openai-compatible-ai.provider';
import { CatalogCacheService } from './infrastructure/catalog-cache.service';
import { PrismaService } from './prisma.service';
import { AiStudioService } from './services/ai-studio.service';
import { ContentBankService } from './services/content-bank.service';
import { CourseTransferService } from './services/course-transfer.service';
import { CourseService } from './services/course.service';
import { CurriculumService } from './services/curriculum.service';
import { MediaAssetService } from './services/media-asset.service';
import { QuestionBankService } from './services/question-bank.service';
import { TaxonomyService } from './services/taxonomy.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
  ],
  controllers: [HealthController, CourseGrpcController],
  providers: [
    PrismaService,
    { provide: APP_FILTER, useClass: DomainRpcExceptionFilter },
    {
      provide: COMMON_TOKENS.CACHE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('RedisCache');
        return new RedisCacheAdapter({
          url: config.get<string>('REDIS_URL', 'redis://localhost:6379'),
          keyPrefix: 'course:',
          logger: (msg) => logger.warn(msg),
        });
      },
    },
    {
      provide: COMMON_TOKENS.EVENT_BUS_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('RabbitMQ');
        return new RabbitMqEventBusAdapter({
          url: config.get<string>('RABBITMQ_URL', 'amqp://guest:guest@localhost:5672'),
          serviceName: 'course-service',
          exchange: config.get<string>('RABBITMQ_EXCHANGE', LMS_EVENTS_EXCHANGE),
          logger: (msg) => logger.warn(msg),
        });
      },
    },
    {
      provide: COURSE_TOKENS.AI_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): AiRuntimeConfig => ({
        configuredProvider: config.get<string>('AI_PROVIDER', 'heuristic'),
        model: config.get<string>('AI_MODEL', ''),
      }),
    },
    {
      provide: COURSE_TOKENS.AI_PROVIDERS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const sharedKey = config.get<string>('AI_API_KEY', '');
        const configured = config.get<string>('AI_PROVIDER', 'heuristic').toLowerCase();
        const customModel = config.get<string>('AI_MODEL', '');
        return [
          new HeuristicAiProvider(),
          new OpenAiCompatibleAiProvider({
            key: 'openai',
            displayName: 'OpenAI',
            endpointUrl: 'https://api.openai.com/v1/chat/completions',
            apiKey: config.get<string>('OPENAI_API_KEY', '') || (configured === 'openai' ? sharedKey : ''),
            model: customModel || 'gpt-4o-mini',
          }),
          new OpenAiCompatibleAiProvider({
            key: 'gemini',
            displayName: 'Google Gemini',
            endpointUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
            apiKey: config.get<string>('GEMINI_API_KEY', '') || (configured === 'gemini' ? sharedKey : ''),
            model: customModel || 'gemini-2.0-flash',
          }),
        ];
      },
    },
    CatalogCacheService,
    DomainEventsSubscriber,
    TaxonomyService,
    CourseService,
    CourseTransferService,
    CurriculumService,
    QuestionBankService,
    ContentBankService,
    MediaAssetService,
    AiStudioService,
  ],
})
export class AppModule {}
