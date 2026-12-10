import type { Observable } from 'rxjs';
import type { HealthRequest, HealthResponse } from './health.types';

export type OAuthProviderKey = 'google' | 'meta';

export interface EmptyRequest {}

export interface MessageResponse {
  success: boolean;
  message: string;
}

export interface TokenDispatchResponse {
  success: boolean;
  message: string;
  previewToken: string;
}

export interface UserIdRequest {
  userId: number;
}

export interface RoleSummaryDto {
  id: number;
  name: string;
  slug: string;
  description: string;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
}

export interface UserDto {
  id: number;
  name: string;
  email: string;
  role: string;
  roleName: string;
  additionalRoles: RoleSummaryDto[];
  directPermissions: string[];
  effectivePermissions: string[];
  canAccessStudio: boolean;
  emailVerifiedAt: string;
  googleLinked: boolean;
  metaLinked: boolean;
  avatarUrl: string;
  commissionPercent: number;
  payoutDetails: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserResponse {
  user: UserDto;
}

export interface RegisterRequest {
  name: string;
  email: string;
  password: string;
  ipAddress: string;
  userAgent: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  ipAddress: string;
  userAgent: string;
}

export interface RefreshTokensRequest {
  refreshToken: string;
  ipAddress: string;
  userAgent: string;
}

export interface LogoutRequest {
  userId: number;
  sessionId: string;
}

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  sessionId: string;
  user: UserDto;
}

export interface OAuthProviderStatusDto {
  provider: string;
  displayName: string;
  enabled: boolean;
}

export interface OAuthProvidersResponse {
  providers: OAuthProviderStatusDto[];
}

export interface StartOAuthRequest {
  provider: string;
  returnTo: string;
}

export interface StartOAuthResponse {
  authorizationUrl: string;
  state: string;
}

export interface CompleteOAuthRequest {
  provider: string;
  code: string;
  state: string;
  ipAddress: string;
  userAgent: string;
}

export interface CompleteOAuthResponse {
  exchangeCode: string;
  returnTo: string;
}

export interface ExchangeOAuthCodeRequest {
  code: string;
}

export interface RequestPasswordResetRequest {
  email: string;
}

export interface ResetPasswordRequest {
  email: string;
  token: string;
  password: string;
}

export interface VerifyEmailRequest {
  token: string;
}

export interface UpdateProfileRequest {
  userId: number;
  name: string;
  avatarUrl: string;
  payoutDetails: string;
}

export interface UpdatePasswordRequest {
  userId: number;
  currentPassword: string;
  newPassword: string;
}

export interface ValidateSessionRequest {
  userId: number;
  sessionId: string;
  ipAddress: string;
}

export interface ValidateSessionResponse {
  valid: boolean;
  reason: string;
  user?: UserDto;
}

export interface SessionDto {
  id: number;
  userId: number;
  userName: string;
  userEmail: string;
  sessionId: string;
  ipAddress: string;
  userAgent: string;
  deviceLabel: string;
  lastActiveAt: string;
  revokedAt: string;
  createdAt: string;
}

export interface SessionsResponse {
  sessions: SessionDto[];
}

export interface RevokeMySessionRequest {
  userId: number;
  sessionRecordId: number;
}

export interface RevokeOtherSessionsRequest {
  userId: number;
  currentSessionId: string;
}

export interface RevokeCountResponse {
  success: boolean;
  revokedCount: number;
}

export interface ListLoginActivityRequest {
  page: number;
  limit: number;
  search: string;
  status: string;
}

export interface PaginatedSessionsResponse {
  items: SessionDto[];
  total: number;
  page: number;
  limit: number;
}

export interface AdminRevokeSessionRequest {
  sessionRecordId: number;
}

export interface PermissionDto {
  id: number;
  key: string;
  name: string;
  group: string;
  description: string;
}

export interface PermissionGroupDto {
  group: string;
  permissions: PermissionDto[];
}

export interface PermissionsCatalogResponse {
  groups: PermissionGroupDto[];
}

export interface RolesResponse {
  roles: RoleSummaryDto[];
}

export interface RoleResponse {
  role: RoleSummaryDto;
}

export interface RoleIdRequest {
  roleId: number;
}

export interface CreateRoleRequest {
  name: string;
  slug: string;
  description: string;
  permissions: string[];
}

export interface UpdateRoleRequest {
  roleId: number;
  name: string;
  description: string;
  permissions: string[];
}

export interface ListUsersRequest {
  page: number;
  limit: number;
  search: string;
  role: string;
}

export interface PaginatedUsersResponse {
  items: UserDto[];
  total: number;
  page: number;
  limit: number;
}

export interface AssignUserRolesRequest {
  userId: number;
  primaryRoleSlug: string;
  additionalRoleSlugs: string[];
}

export interface UpdateUserPermissionsRequest {
  userId: number;
  permissions: string[];
}

export interface ApiTokenDto {
  id: number;
  userId: number;
  name: string;
  abilities: string[];
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
}

export interface IssueApiTokenRequest {
  userId: number;
  name: string;
  abilities: string[];
  expiresAt: string;
}

export interface IssuedApiTokenResponse {
  token: ApiTokenDto;
  plainText: string;
}

export interface ApiTokensResponse {
  tokens: ApiTokenDto[];
}

export interface RevokeApiTokenRequest {
  userId: number;
  tokenId: number;
  allowAnyUser: boolean;
}

export interface ValidateApiTokenRequest {
  bearerToken: string;
  requiredAbility: string;
}

export interface ValidateApiTokenResponse {
  valid: boolean;
  reason: string;
  statusCode: number;
  token?: ApiTokenDto;
  user?: UserDto;
}

export interface IAuthGrpcClient {
  health(req: HealthRequest): Observable<HealthResponse>;
  register(req: RegisterRequest): Observable<AuthTokensResponse>;
  login(req: LoginRequest): Observable<AuthTokensResponse>;
  refreshTokens(req: RefreshTokensRequest): Observable<AuthTokensResponse>;
  logout(req: LogoutRequest): Observable<MessageResponse>;
  getOAuthProviders(req: EmptyRequest): Observable<OAuthProvidersResponse>;
  startOAuth(req: StartOAuthRequest): Observable<StartOAuthResponse>;
  completeOAuth(req: CompleteOAuthRequest): Observable<CompleteOAuthResponse>;
  exchangeOAuthCode(req: ExchangeOAuthCodeRequest): Observable<AuthTokensResponse>;
  requestPasswordReset(req: RequestPasswordResetRequest): Observable<TokenDispatchResponse>;
  resetPassword(req: ResetPasswordRequest): Observable<MessageResponse>;
  requestEmailVerification(req: UserIdRequest): Observable<TokenDispatchResponse>;
  verifyEmail(req: VerifyEmailRequest): Observable<MessageResponse>;
  getProfile(req: UserIdRequest): Observable<UserResponse>;
  updateProfile(req: UpdateProfileRequest): Observable<UserResponse>;
  updatePassword(req: UpdatePasswordRequest): Observable<MessageResponse>;
  validateSession(req: ValidateSessionRequest): Observable<ValidateSessionResponse>;
  listMySessions(req: UserIdRequest): Observable<SessionsResponse>;
  revokeMySession(req: RevokeMySessionRequest): Observable<MessageResponse>;
  revokeOtherSessions(req: RevokeOtherSessionsRequest): Observable<RevokeCountResponse>;
  listLoginActivity(req: ListLoginActivityRequest): Observable<PaginatedSessionsResponse>;
  adminRevokeSession(req: AdminRevokeSessionRequest): Observable<MessageResponse>;
  listPermissionsCatalog(req: EmptyRequest): Observable<PermissionsCatalogResponse>;
  listRoles(req: EmptyRequest): Observable<RolesResponse>;
  createRole(req: CreateRoleRequest): Observable<RoleResponse>;
  updateRole(req: UpdateRoleRequest): Observable<RoleResponse>;
  deleteRole(req: RoleIdRequest): Observable<MessageResponse>;
  listUsers(req: ListUsersRequest): Observable<PaginatedUsersResponse>;
  getUsersByIds(req: { userIds: number[] }): Observable<{ users: UserDto[] }>;
  getUserByEmail(req: { email: string }): Observable<{ found: boolean; user?: UserDto }>;
  assignUserRoles(req: AssignUserRolesRequest): Observable<UserResponse>;
  updateUserPermissions(req: UpdateUserPermissionsRequest): Observable<UserResponse>;
  issueApiToken(req: IssueApiTokenRequest): Observable<IssuedApiTokenResponse>;
  listApiTokens(req: UserIdRequest): Observable<ApiTokensResponse>;
  revokeApiToken(req: RevokeApiTokenRequest): Observable<MessageResponse>;
  validateApiToken(req: ValidateApiTokenRequest): Observable<ValidateApiTokenResponse>;
}
