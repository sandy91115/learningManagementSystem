import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { COMMON_TOKENS, type ICachePort } from '@lokshala/common';
import type { Request, Response } from 'express';
import { RATE_LIMIT_META_KEY, type RateLimitRule } from '../decorators';
import { extractRequestContext } from '../request-context';

@Injectable()
export class RedisRateLimitGuard implements CanActivate {
  private readonly defaultMax: number;
  private readonly defaultTtl: number;

  constructor(
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    private readonly reflector: Reflector,
    config: ConfigService,
  ) {
    this.defaultMax = Number(config.get<string>('RATE_LIMIT_DEFAULT_MAX', '120'));
    this.defaultTtl = Number(config.get<string>('RATE_LIMIT_TTL_SECONDS', '60'));
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();

    const custom = this.reflector.getAllAndOverride<RateLimitRule>(RATE_LIMIT_META_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const bucket = custom?.bucket ?? 'global';
    const max = custom?.max ?? this.defaultMax;
    const ttl = custom?.ttlSeconds ?? this.defaultTtl;
    const { ipAddress } = extractRequestContext(req);
    const key = `rl:${bucket}:${ipAddress || 'unknown'}`;

    const count = await this.cache.incrWithTtl(key, ttl);
    if (count === 0) {
      // Redis offline: fail open so local development stays usable.
      return true;
    }

    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - count)));

    if (count > max) {
      throw new HttpException(
        { message: 'Too many requests. Please slow down and try again shortly.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
