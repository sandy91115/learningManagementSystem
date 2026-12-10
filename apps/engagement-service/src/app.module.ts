import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { ClientsModule, Transport } from '@nestjs/microservices';
import {
  COMMON_TOKENS,
  RabbitMqEventBusAdapter,
  RedisCacheAdapter,
} from '@lokshala/common';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_LOADER_OPTIONS,
  GRPC_PACKAGES,
  GRPC_PROTO_PATHS,
  LMS_EVENTS_EXCHANGE,
} from '@lokshala/contracts';
import { MAILER_PORT_TOKEN } from './domain/mailer.port';
import { EngagementGrpcController } from './engagement.grpc.controller';
import { DomainEventsSubscriber } from './events.subscriber';
import { DomainRpcExceptionFilter } from './filters/domain-rpc-exception.filter';
import { HealthController } from './health.controller';
import { RemoteClientsService } from './infrastructure/remote-clients.service';
import { SmtpMailerAdapter } from './infrastructure/smtp-mailer.adapter';
import { PrismaService } from './prisma.service';
import { EmailTemplateService } from './services/email-template.service';
import { NotificationService } from './services/notification.service';
import { ReminderService } from './services/reminder.service';
import { ReportService } from './services/report.service';
import { SettingsService } from './services/settings.service';
import { WebhookService } from './services/webhook.service';

function grpcClient(name: symbol, envKey: string, fallback: string, pkg: string, protoPath: string) {
  return {
    name,
    inject: [ConfigService],
    useFactory: (config: ConfigService) => ({
      transport: Transport.GRPC as const,
      options: {
        url: config.get<string>(envKey, fallback),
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
    ClientsModule.registerAsync([
      grpcClient(GRPC_CLIENT_TOKENS.AUTH, 'AUTH_GRPC_URL', 'localhost:50051', GRPC_PACKAGES.AUTH, GRPC_PROTO_PATHS.AUTH),
      grpcClient(GRPC_CLIENT_TOKENS.COURSE, 'COURSE_GRPC_URL', 'localhost:50052', GRPC_PACKAGES.COURSE, GRPC_PROTO_PATHS.COURSE),
      grpcClient(GRPC_CLIENT_TOKENS.LEARNING, 'LEARNING_GRPC_URL', 'localhost:50053', GRPC_PACKAGES.LEARNING, GRPC_PROTO_PATHS.LEARNING),
      grpcClient(GRPC_CLIENT_TOKENS.COMMERCE, 'COMMERCE_GRPC_URL', 'localhost:50054', GRPC_PACKAGES.COMMERCE, GRPC_PROTO_PATHS.COMMERCE),
    ]),
  ],
  controllers: [HealthController, EngagementGrpcController],
  providers: [
    PrismaService,
    RemoteClientsService,
    { provide: MAILER_PORT_TOKEN, useClass: SmtpMailerAdapter },
    {
      provide: COMMON_TOKENS.CACHE_PORT,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('RedisCache');
        return new RedisCacheAdapter({
          url: config.get<string>('REDIS_URL', 'redis://localhost:6379'),
          keyPrefix: 'engagement:',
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
          serviceName: 'engagement-service',
          exchange: config.get<string>('RABBITMQ_EXCHANGE', LMS_EVENTS_EXCHANGE),
          logger: (msg) => logger.warn(msg),
        });
      },
    },
    { provide: APP_FILTER, useClass: DomainRpcExceptionFilter },
    NotificationService,
    EmailTemplateService,
    SettingsService,
    ReminderService,
    WebhookService,
    ReportService,
    DomainEventsSubscriber,
  ],
})
export class AppModule {}
