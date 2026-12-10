import { Controller, Inject } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { COMMON_TOKENS, type ICachePort, type IEventBusPort } from '@lokshala/common';
import {
  GRPC_SERVICES,
  type AdminRevokeSessionRequest,
  type ApiTokensResponse,
  type AssignUserRolesRequest,
  type AuthTokensResponse,
  type CompleteOAuthRequest,
  type CompleteOAuthResponse,
  type CreateRoleRequest,
  type ExchangeOAuthCodeRequest,
  type HealthResponse,
  type IssueApiTokenRequest,
  type IssuedApiTokenResponse,
  type ListLoginActivityRequest,
  type ListUsersRequest,
  type LoginRequest,
  type LogoutRequest,
  type MessageResponse,
  type OAuthProvidersResponse,
  type PaginatedSessionsResponse,
  type PaginatedUsersResponse,
  type PermissionsCatalogResponse,
  type RefreshTokensRequest,
  type RegisterRequest,
  type RequestPasswordResetRequest,
  type ResetPasswordRequest,
  type RevokeApiTokenRequest,
  type RevokeCountResponse,
  type RevokeMySessionRequest,
  type RevokeOtherSessionsRequest,
  type RoleIdRequest,
  type RoleResponse,
  type RolesResponse,
  type SessionsResponse,
  type StartOAuthRequest,
  type StartOAuthResponse,
  type TokenDispatchResponse,
  type UpdatePasswordRequest,
  type UpdateProfileRequest,
  type UpdateRoleRequest,
  type UpdateUserPermissionsRequest,
  type UserIdRequest,
  type UserResponse,
  type ValidateApiTokenRequest,
  type ValidateApiTokenResponse,
  type ValidateSessionRequest,
  type ValidateSessionResponse,
  type VerifyEmailRequest,
} from '@lokshala/contracts';
import { PrismaService } from './prisma/prisma.service';
import { ApiTokenService } from './services/api-token.service';
import { AuthService } from './services/auth.service';
import { OAuthService } from './services/oauth.service';
import { RbacService } from './services/rbac.service';
import { SessionService } from './services/session.service';

@Controller()
export class AuthGrpcController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly oauthService: OAuthService,
    private readonly sessionService: SessionService,
    private readonly rbacService: RbacService,
    private readonly apiTokenService: ApiTokenService,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  @GrpcMethod(GRPC_SERVICES.AUTH, 'Health')
  async health(): Promise<HealthResponse> {
    const [dbUp, redisUp] = await Promise.all([this.prisma.isHealthy(), this.cache.ping()]);
    const rmqUp = this.eventBus.isConnected();
    return {
      service: 'auth-service',
      status: dbUp && redisUp && rmqUp ? 'ok' : 'degraded',
      database: dbUp ? 'up' : 'down',
      redis: redisUp ? 'up' : 'down',
      rabbitmq: rmqUp ? 'up' : 'down',
      timestamp: new Date().toISOString(),
    };
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'Register')
  register(req: RegisterRequest): Promise<AuthTokensResponse> {
    return this.authService.register(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'Login')
  login(req: LoginRequest): Promise<AuthTokensResponse> {
    return this.authService.login(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'RefreshTokens')
  refreshTokens(req: RefreshTokensRequest): Promise<AuthTokensResponse> {
    return this.authService.refreshTokens(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'Logout')
  logout(req: LogoutRequest): Promise<MessageResponse> {
    return this.authService.logout(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'GetOAuthProviders')
  getOAuthProviders(): OAuthProvidersResponse {
    return this.oauthService.getProviders();
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'StartOAuth')
  startOAuth(req: StartOAuthRequest): Promise<StartOAuthResponse> {
    return this.oauthService.startOAuth(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'CompleteOAuth')
  completeOAuth(req: CompleteOAuthRequest): Promise<CompleteOAuthResponse> {
    return this.oauthService.completeOAuth(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ExchangeOAuthCode')
  exchangeOAuthCode(req: ExchangeOAuthCodeRequest): Promise<AuthTokensResponse> {
    return this.oauthService.exchangeOAuthCode(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'RequestPasswordReset')
  requestPasswordReset(req: RequestPasswordResetRequest): Promise<TokenDispatchResponse> {
    return this.authService.requestPasswordReset(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ResetPassword')
  resetPassword(req: ResetPasswordRequest): Promise<MessageResponse> {
    return this.authService.resetPassword(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'RequestEmailVerification')
  requestEmailVerification(req: UserIdRequest): Promise<TokenDispatchResponse> {
    return this.authService.requestEmailVerification(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'VerifyEmail')
  verifyEmail(req: VerifyEmailRequest): Promise<MessageResponse> {
    return this.authService.verifyEmail(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'GetProfile')
  getProfile(req: UserIdRequest): Promise<UserResponse> {
    return this.authService.getProfile(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'UpdateProfile')
  updateProfile(req: UpdateProfileRequest): Promise<UserResponse> {
    return this.authService.updateProfile(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'UpdatePassword')
  updatePassword(req: UpdatePasswordRequest): Promise<MessageResponse> {
    return this.authService.updatePassword(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ValidateSession')
  validateSession(req: ValidateSessionRequest): Promise<ValidateSessionResponse> {
    return this.sessionService.validateAndTouch(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ListMySessions')
  listMySessions(req: UserIdRequest): Promise<SessionsResponse> {
    return this.sessionService.listMySessions(req.userId);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'RevokeMySession')
  revokeMySession(req: RevokeMySessionRequest): Promise<MessageResponse> {
    return this.sessionService.revokeMySession(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'RevokeOtherSessions')
  revokeOtherSessions(req: RevokeOtherSessionsRequest): Promise<RevokeCountResponse> {
    return this.sessionService.revokeOtherSessions(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ListLoginActivity')
  listLoginActivity(req: ListLoginActivityRequest): Promise<PaginatedSessionsResponse> {
    return this.sessionService.listLoginActivity(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'AdminRevokeSession')
  adminRevokeSession(req: AdminRevokeSessionRequest): Promise<MessageResponse> {
    return this.sessionService.adminRevokeSession(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ListPermissionsCatalog')
  listPermissionsCatalog(): Promise<PermissionsCatalogResponse> {
    return this.rbacService.listPermissionsCatalog();
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ListRoles')
  listRoles(): Promise<RolesResponse> {
    return this.rbacService.listRoles();
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'CreateRole')
  createRole(req: CreateRoleRequest): Promise<RoleResponse> {
    return this.rbacService.createRole(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'UpdateRole')
  updateRole(req: UpdateRoleRequest): Promise<RoleResponse> {
    return this.rbacService.updateRole(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'DeleteRole')
  deleteRole(req: RoleIdRequest): Promise<MessageResponse> {
    return this.rbacService.deleteRole(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ListUsers')
  listUsers(req: ListUsersRequest): Promise<PaginatedUsersResponse> {
    return this.rbacService.listUsers(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'GetUsersByIds')
  getUsersByIds(req: { userIds: number[] }) {
    return this.rbacService.getUsersByIds(req.userIds ?? []);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'GetUserByEmail')
  getUserByEmail(req: { email: string }) {
    return this.rbacService.getUserByEmail(req.email);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'AssignUserRoles')
  assignUserRoles(req: AssignUserRolesRequest): Promise<UserResponse> {
    return this.rbacService.assignUserRoles(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'UpdateUserPermissions')
  updateUserPermissions(req: UpdateUserPermissionsRequest): Promise<UserResponse> {
    return this.rbacService.updateUserPermissions(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'IssueApiToken')
  issueApiToken(req: IssueApiTokenRequest): Promise<IssuedApiTokenResponse> {
    return this.apiTokenService.issue(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ListApiTokens')
  listApiTokens(req: UserIdRequest): Promise<ApiTokensResponse> {
    return this.apiTokenService.list(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'RevokeApiToken')
  revokeApiToken(req: RevokeApiTokenRequest): Promise<MessageResponse> {
    return this.apiTokenService.revoke(req);
  }

  @GrpcMethod(GRPC_SERVICES.AUTH, 'ValidateApiToken')
  validateApiToken(req: ValidateApiTokenRequest): Promise<ValidateApiTokenResponse> {
    return this.apiTokenService.validate(req);
  }
}
