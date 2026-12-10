import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { ApiTokenDto, UserDto } from '@lokshala/contracts';
import type { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  authUser?: UserDto;
  authSessionId?: string;
  apiToken?: ApiTokenDto;
}

export const PERMISSIONS_META_KEY = 'lokshala:permissions';
export const STUDIO_ACCESS_META_KEY = 'lokshala:studio_access';
export const API_ABILITY_META_KEY = 'lokshala:api_ability';
export const RATE_LIMIT_META_KEY = 'lokshala:rate_limit';

export interface RateLimitRule {
  bucket: string;
  max: number;
  ttlSeconds: number;
}

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_META_KEY, permissions);

export const RequireStudioAccess = () => SetMetadata(STUDIO_ACCESS_META_KEY, true);

export const RequireApiAbility = (ability: string) => SetMetadata(API_ABILITY_META_KEY, ability);

export const RateLimit = (bucket: string, max: number, ttlSeconds = 60) =>
  SetMetadata(RATE_LIMIT_META_KEY, { bucket, max, ttlSeconds } satisfies RateLimitRule);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UserDto => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.authUser!;
  },
);

export const CurrentSessionId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.authSessionId ?? '';
  },
);

export const CurrentApiToken = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ApiTokenDto => {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return req.apiToken!;
  },
);
