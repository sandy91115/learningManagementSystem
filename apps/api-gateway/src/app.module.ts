import { Inject, Logger, Module, OnModuleDestroy } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { COMMON_TOKENS, RedisCacheAdapter, type ICachePort } from '@lokshala/common';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_LOADER_OPTIONS,
  GRPC_PACKAGES,
  GRPC_PROTO_PATHS,
} from '@lokshala/contracts';
import { GrpcToHttpExceptionFilter } from './common/grpc-to-http.filter';
import { ApiTokenGuard } from './common/guards/api-token.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { RedisRateLimitGuard } from './common/guards/redis-rate-limit.guard';
import { MediaStorageService } from './common/media-storage.service';
import { AdminCommerceController } from './controllers/admin-commerce.controller';
import { AdminContentController } from './controllers/admin-content.controller';
import { AdminCourseController } from './controllers/admin-course.controller';
import { AdminEngagementController } from './controllers/admin-engagement.controller';
import { AdminLearningController } from './controllers/admin-learning.controller';
import { AdminRbacController } from './controllers/admin-rbac.controller';
import { ApiTokenController } from './controllers/api-token.controller';
import { AuthController } from './controllers/auth.controller';
import { CatalogController } from './controllers/catalog.controller';
import { CommerceController } from './controllers/commerce.controller';
import { EngagementController } from './controllers/engagement.controller';
import { HealthController } from './controllers/health.controller';
import { LearningController } from './controllers/learning.controller';
import { ProfileController } from './controllers/profile.controller';

function grpcClientRegistration(
  name: symbol,
  envKey: string,
  fallbackUrl: string,
  pkg: string,
  protoPath: string,
) {
  return {
    name,
    inject: [ConfigService],
    useFactory: (config: ConfigService) => ({
      transport: Transport.GRPC as const,
      options: {
        url: config.get<string>(envKey, fallbackUrl),
        package: pkg,
        protoPath,
        loader: GRPC_LOADER_OPTIONS,
      },
    }),
  };
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    JwtModule.register({}),
    ClientsModule.registerAsync([
      grpcClientRegistration(
        GRPC_CLIENT_TOKENS.AUTH,
        'AUTH_GRPC_URL',
        'localhost:50051',
        GRPC_PACKAGES.AUTH,
        GRPC_PROTO_PATHS.AUTH,
      ),
      grpcClientRegistration(
        GRPC_CLIENT_TOKENS.COURSE,
        'COURSE_GRPC_URL',
        'localhost:50052',
        GRPC_PACKAGES.COURSE,
        GRPC_PROTO_PATHS.COURSE,
      ),
      grpcClientRegistration(
        GRPC_CLIENT_TOKENS.LEARNING,
        'LEARNING_GRPC_URL',
        'localhost:50053',
        GRPC_PACKAGES.LEARNING,
        GRPC_PROTO_PATHS.LEARNING,
      ),
      grpcClientRegistration(
        GRPC_CLIENT_TOKENS.COMMERCE,
        'COMMERCE_GRPC_URL',
        'localhost:50054',
        GRPC_PACKAGES.COMMERCE,
        GRPC_PROTO_PATHS.COMMERCE,
      ),
      grpcClientRegistration(
        GRPC_CLIENT_TOKENS.ENGAGEMENT,
        'ENGAGEMENT_GRPC_URL',
        'localhost:50055',
        GRPC_PACKAGES.ENGAGEMENT,
        GRPC_PROTO_PATHS.ENGAGEMENT,
      ),
    ]),
  ],
  controllers: [
    HealthController,
    CatalogController,
    LearningController,
    CommerceController,
    EngagementController,
    ApiTokenController,
    AuthController,
    ProfileController,
    AdminRbacController,
    AdminCourseController,
    AdminContentController,
    AdminLearningController,
    AdminCommerceController,
    AdminEngagementController,
  ],
  providers: [
    MediaStorageService,
    {
      provide: COMMON_TOKENS.CACHE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('GatewayRedis');
        return new RedisCacheAdapter({
          url: config.get<string>('REDIS_URL', 'redis://localhost:6379'),
          keyPrefix: 'gw:',
          logger: (msg) => logger.warn(msg),
        });
      },
    },
    { provide: APP_FILTER, useClass: GrpcToHttpExceptionFilter },
    { provide: APP_GUARD, useClass: RedisRateLimitGuard },
    JwtAuthGuard,
    PermissionsGuard,
    ApiTokenGuard,
  ],
})
export class AppModule implements OnModuleDestroy {
  constructor(@Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort) {}

  async onModuleDestroy(): Promise<void> {
    await this.cache.close();
  }
}
