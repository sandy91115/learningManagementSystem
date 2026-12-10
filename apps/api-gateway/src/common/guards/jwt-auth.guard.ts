import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { ClientGrpc } from '@nestjs/microservices';
import { GRPC_CLIENT_TOKENS, GRPC_SERVICES, type IAuthGrpcClient } from '@lokshala/contracts';
import type { AuthenticatedRequest } from '../decorators';
import { callGrpc } from '../grpc-call.helper';
import { extractBearerToken, extractRequestContext } from '../request-context';

interface JwtClaims {
  sub: number;
  sid: string;
  role: string;
  email: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate, OnModuleInit {
  private authClient!: IAuthGrpcClient;
  private readonly secret: string;

  constructor(
    @Inject(GRPC_CLIENT_TOKENS.AUTH) private readonly grpcClient: ClientGrpc,
    private readonly jwtService: JwtService,
    config: ConfigService,
  ) {
    this.secret = config.get<string>(
      'JWT_ACCESS_SECRET',
      'change-me-access-secret-min-32-chars-lokshala-dev',
    );
  }

  onModuleInit(): void {
    this.authClient = this.grpcClient.getService<IAuthGrpcClient>(GRPC_SERVICES.AUTH);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractBearerToken(req);
    if (!token) {
      throw new UnauthorizedException('Missing Bearer access token.');
    }

    let claims: JwtClaims;
    try {
      claims = await this.jwtService.verifyAsync<JwtClaims>(token, { secret: this.secret });
    } catch {
      throw new UnauthorizedException('Access token is invalid or expired.');
    }

    const { ipAddress } = extractRequestContext(req);
    const result = await callGrpc(
      this.authClient.validateSession({
        userId: claims.sub,
        sessionId: claims.sid,
        ipAddress,
      }),
    );

    if (!result.valid || !result.user) {
      throw new UnauthorizedException(result.reason || 'Session is no longer active.');
    }

    req.authUser = result.user;
    req.authSessionId = claims.sid;
    return true;
  }
}
