import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { ClientGrpc } from '@nestjs/microservices';
import { GRPC_CLIENT_TOKENS, GRPC_SERVICES, type IAuthGrpcClient } from '@lokshala/contracts';
import { API_ABILITY_META_KEY, type AuthenticatedRequest } from '../decorators';
import { callGrpc } from '../grpc-call.helper';
import { extractBearerToken } from '../request-context';

@Injectable()
export class ApiTokenGuard implements CanActivate, OnModuleInit {
  private authClient!: IAuthGrpcClient;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly grpcClient: ClientGrpc,
    private readonly reflector: Reflector,
  ) {}

  onModuleInit(): void {
    this.authClient = this.grpcClient.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const bearer = extractBearerToken(req);
    if (!bearer) {
      throw new UnauthorizedException('Unauthenticated. Provide a Bearer API token.');
    }

    const requiredAbility =
      this.reflector.getAllAndOverride<string>(API_ABILITY_META_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? '';

    const result = await callGrpc(
      this.authClient.validateApiToken({ bearerToken: bearer, requiredAbility }),
    );

    if (!result.valid || !result.user || !result.token) {
      if (result.statusCode === 403) {
        throw new ForbiddenException(result.reason);
      }
      throw new UnauthorizedException(result.reason || 'Invalid or expired API token.');
    }

    req.authUser = result.user;
    req.apiToken = result.token;
    return true;
  }
}
