import { Controller, Inject } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { COMMON_TOKENS, type ICachePort, type IEventBusPort } from '@lokshala/common';
import { GRPC_SERVICES, type HealthResponse } from '@lokshala/contracts';
import { PrismaService } from './prisma.service';

@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  @GrpcMethod(GRPC_SERVICES.ENGAGEMENT, 'Health')
  async health(): Promise<HealthResponse> {
    const [dbUp, redisUp] = await Promise.all([this.prisma.isHealthy(), this.cache.ping()]);
    const rmqUp = this.eventBus.isConnected();
    return {
      service: 'engagement-service',
      status: dbUp && redisUp && rmqUp ? 'ok' : 'degraded',
      database: dbUp ? 'up' : 'down',
      redis: redisUp ? 'up' : 'down',
      rabbitmq: rmqUp ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    };
  }
}