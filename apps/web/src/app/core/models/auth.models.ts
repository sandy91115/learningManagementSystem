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

export interface AuthTokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  sessionId: string;
  user: UserDto;
}

export interface OAuthProviderStatus {
  provider: 'google' | 'meta' | string;
  displayName: string;
  enabled: boolean;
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

export interface ApiTokenDto {
  id: number;
  userId: number;
  name: string;
  abilities: string[];
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
}

export interface ServiceHealthDto {
  service: string;
  status: string;
  database: string;
  redis: string;
  rabbitmq: string;
  timestamp: string;
}

export interface SystemHealthResponse {
  gateway: { service: string; status: string; redis: string };
  status: string;
  timestamp: string;
  services: ServiceHealthDto[];
}

export interface TokenDispatchResponse {
  success: boolean;
  message: string;
  previewToken: string;
}
