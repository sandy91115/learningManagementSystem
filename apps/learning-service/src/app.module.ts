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
import { DomainEventsSubscriber } from './events.subscriber';
import { DomainRpcExceptionFilter } from './filters/domain-rpc-exception.filter';
import { HealthController } from './health.controller';
import { RemoteClientsService } from './infrastructure/remote-clients.service';
import { LearningGrpcController } from './learning.grpc.controller';
import { PrismaService } from './prisma.service';
import { AssignmentService } from './services/assignment.service';
import { CommunityService } from './services/community.service';
import { EnrollmentService } from './services/enrollment.service';
import { GradebookService } from './services/gradebook.service';
import { QuizAttemptService } from './services/quiz-attempt.service';
import { ScheduleService } from './services/schedule.service';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ClientsModule.registerAsync([
      {
        name: GRPC_CLIENT_TOKENS.AUTH,
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            url: config.get<string>('AUTH_GRPC_URL', 'localhost:50051'),
            package: GRPC_PACKAGES.AUTH,
            protoPath: GRPC_PROTO_PATHS.AUTH,
            loader: GRPC_LOADER_OPTIONS,
          },
        }),
      },
      {
        name: GRPC_CLIENT_TOKENS.COURSE,
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            url: config.get<string>('COURSE_GRPC_URL', 'localhost:50052'),
            package: GRPC_PACKAGES.COURSE,
            protoPath: GRPC_PROTO_PATHS.COURSE,
            loader: GRPC_LOADER_OPTIONS,
          },
        }),
      },
    ]),
  ],
  controllers: [HealthController, LearningGrpcController],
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
          keyPrefix: 'learning:',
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
          serviceName: 'learning-service',
          exchange: config.get<string>('RABBITMQ_EXCHANGE', LMS_EVENTS_EXCHANGE),
          logger: (msg) => logger.warn(msg),
        });
      },
    },
    RemoteClientsService,
    EnrollmentService,
    QuizAttemptService,
    AssignmentService,
    GradebookService,
    ScheduleService,
    CommunityService,
    DomainEventsSubscriber,
  ],
})
export class AppModule {}
