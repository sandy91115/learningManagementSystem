import { Controller, Get, Inject, OnModuleInit } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { COMMON_TOKENS, type ICachePort } from '@lokshala/common';
import {
  GRPC_CLIENT_TOKENS,
  GRPC_SERVICES,
  type HealthResponse,
  type IHealthGrpcClient,
} from '@lokshala/contracts';
import { callGrpc } from '../common/grpc-call.helper';

@ApiTags('System Health')
@Controller('v1/health')
export class HealthController implements OnModuleInit {
  private clients: Array<{ name: string; client: IHealthGrpcClient }> = [];

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly authGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.COURSE) private readonly courseGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.LEARNING) private readonly learningGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.COMMERCE) private readonly commerceGrpc: ClientGrpc,
    @Inject(GRPC_CLIENT_TOKENS.ENGAGEMENT) private readonly engagementGrpc: ClientGrpc,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
  ) {}

  onModuleInit(): void {
    this.clients = [
      { name: 'auth-service', client: this.authGrpc.getService<IHealthGrpcClient>(GRPC_SERVICES.AUTH) },
      { name: 'course-service', client: this.courseGrpc.getService<IHealthGrpcClient>(GRPC_SERVICES.COURSE) },
      { name: 'learning-service', client: this.learningGrpc.getService<IHealthGrpcClient>(GRPC_SERVICES.LEARNING) },
      { name: 'commerce-service', client: this.commerceGrpc.getService<IHealthGrpcClient>(GRPC_SERVICES.COMMERCE) },
      { name: 'engagement-service', client: this.engagementGrpc.getService<IHealthGrpcClient>(GRPC_SERVICES.ENGAGEMENT) },
    ];
  }

  @Get()
  @ApiOperation({ summary: 'Aggregate gRPC health probe across all 5 microservices & gateway Redis' })
  async check() {
    const [redisUp, services] = await Promise.all([
      this.cache.ping(),
      Promise.all(this.clients.map((entry) => this.probe(entry.name, entry.client))),
    ]);

    const allOk = redisUp && services.every((s) => s.status === 'ok');
    return {
      gateway: {
        service: 'api-gateway',
        status: redisUp ? 'ok' : 'degraded',
        redis: redisUp ? 'up' : 'down',
      },
      status: allOk ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      services,
    };
  }

  private async probe(name: string, client: IHealthGrpcClient): Promise<HealthResponse> {
    try {
      return await callGrpc(client.health({}), 2000);
    } catch {
      return {
        service: name,
        status: 'unreachable',
        database: 'unknown',
        redis: 'unknown',
        rabbitmq: 'unknown',
        timestamp: new Date().toISOString(),
      };
    }
  }
}
