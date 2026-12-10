import { Inject, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import {
  COMMON_TOKENS,
  RabbitMqEventBusAdapter,
  RedisCacheAdapter,
  ScryptHashingAdapter,
  type ICachePort,
  type IEventBusPort,
} from '@lokshala/common';
import { LMS_EVENTS_EXCHANGE } from '@lokshala/contracts';
import { AuthGrpcController } from './auth.grpc.controller';
import { AUTH_TOKENS } from './auth.tokens';
import type { AuthRuntimeConfig } from './domain/ports';
import { DomainRpcExceptionFilter } from './filters/domain-rpc-exception.filter';
import { JwtTokenSigner } from './infrastructure/jwt-token.signer';
import { GoogleOAuthProvider } from './infrastructure/oauth/google-oauth.provider';
import { MetaOAuthProvider } from './infrastructure/oauth/meta-oauth.provider';
import { PrismaApiTokenRepository } from './infrastructure/repositories/prisma-api-token.repository';
import { PrismaRecoveryTokenRepository } from './infrastructure/repositories/prisma-recovery-token.repository';
import { PrismaRoleRepository } from './infrastructure/repositories/prisma-role.repository';
import { PrismaSessionRepository } from './infrastructure/repositories/prisma-session.repository';
import { PrismaUserRepository } from './infrastructure/repositories/prisma-user.repository';
import { PrismaService } from './prisma/prisma.service';
import { ApiTokenService } from './services/api-token.service';
import { AuthService } from './services/auth.service';
import { OAuthService } from './services/oauth.service';
import { RbacService } from './services/rbac.service';
import { SessionService } from './services/session.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    JwtModule.register({}),
  ],
  controllers: [AuthGrpcController],
  providers: [
    PrismaService,
    { provide: APP_FILTER, useClass: DomainRpcExceptionFilter },
    {
      provide: AUTH_TOKENS.AUTH_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService): AuthRuntimeConfig => {
        const nodeEnv = config.get<string>('NODE_ENV', 'development');
        const jwtAccessSecret = config.get<string>(
          'JWT_ACCESS_SECRET',
          'change-me-access-secret-min-32-chars-lokshala-dev',
        );
        const jwtRefreshSecret = config.get<string>(
          'JWT_REFRESH_SECRET',
          'change-me-refresh-secret-min-32-chars-lokshala-dev',
        );
        if (nodeEnv === 'production' && jwtAccessSecret.startsWith('change-me')) {
          throw new Error('JWT_ACCESS_SECRET must be set to a strong secret in production.');
        }
        return {
          nodeEnv,
          jwtAccessSecret,
          jwtRefreshSecret,
          jwtAccessTtlSeconds: Number(config.get<string>('JWT_ACCESS_TTL_SECONDS', '900')),
          jwtRefreshTtlSeconds: Number(config.get<string>('JWT_REFRESH_TTL_SECONDS', '604800')),
          registrationOpen: config.get<string>('REGISTRATION_OPEN', 'true') !== 'false',
          maxActiveSessions: Number(config.get<string>('MAX_ACTIVE_SESSIONS', '5')),
        };
      },
    },
    { provide: COMMON_TOKENS.HASHING_PORT, useClass: ScryptHashingAdapter },
    {
      provide: COMMON_TOKENS.CACHE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('RedisCache');
        return new RedisCacheAdapter({
          url: config.get<string>('REDIS_URL', 'redis://localhost:6379'),
          keyPrefix: 'auth:',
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
          serviceName: 'auth-service',
          exchange: config.get<string>('RABBITMQ_EXCHANGE', LMS_EVENTS_EXCHANGE),
          logger: (msg) => logger.warn(msg),
        });
      },
    },
    {
      provide: AUTH_TOKENS.TOKEN_SIGNER,
      inject: [JwtService, AUTH_TOKENS.AUTH_CONFIG],
      useFactory: (jwt: JwtService, cfg: AuthRuntimeConfig) =>
        new JwtTokenSigner(jwt, cfg.jwtAccessSecret),
    },
    {
      provide: AUTH_TOKENS.OAUTH_PROVIDERS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        new GoogleOAuthProvider({
          enabled: config.get<string>('GOOGLE_OAUTH_ENABLED', 'false') === 'true',
          clientId: config.get<string>('GOOGLE_CLIENT_ID', ''),
          clientSecret: config.get<string>('GOOGLE_CLIENT_SECRET', ''),
          redirectUri: config.get<string>(
            'GOOGLE_REDIRECT_URI',
            'http://localhost:3000/api/v1/auth/google/callback',
          ),
        }),
        new MetaOAuthProvider({
          enabled: config.get<string>('META_OAUTH_ENABLED', 'false') === 'true',
          appId: config.get<string>('META_APP_ID', ''),
          appSecret: config.get<string>('META_APP_SECRET', ''),
          redirectUri: config.get<string>(
            'META_REDIRECT_URI',
            'http://localhost:3000/api/v1/auth/meta/callback',
          ),
          graphVersion: config.get<string>('META_GRAPH_VERSION', 'v22.0'),
        }),
      ],
    },
    { provide: AUTH_TOKENS.USER_REPOSITORY, useClass: PrismaUserRepository },
    { provide: AUTH_TOKENS.ROLE_REPOSITORY, useClass: PrismaRoleRepository },
    { provide: AUTH_TOKENS.SESSION_REPOSITORY, useClass: PrismaSessionRepository },
    { provide: AUTH_TOKENS.API_TOKEN_REPOSITORY, useClass: PrismaApiTokenRepository },
    { provide: AUTH_TOKENS.RECOVERY_TOKEN_REPOSITORY, useClass: PrismaRecoveryTokenRepository },
    RbacService,
    SessionService,
    AuthService,
    OAuthService,
    ApiTokenService,
  ],
})
export class AppModule implements OnModuleInit, OnModuleDestroy {
  constructor(
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.eventBus instanceof RabbitMqEventBusAdapter) {
      await this.eventBus.connect();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.eventBus.close(), this.cache.close()]);
  }
}
