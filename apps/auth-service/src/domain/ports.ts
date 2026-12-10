import type { OAuthProviderKey } from '@lokshala/contracts';

export interface AuthRuntimeConfig {
  nodeEnv: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessTtlSeconds: number;
  jwtRefreshTtlSeconds: number;
  registrationOpen: boolean;
  maxActiveSessions: number;
}

export interface RoleRecord {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
}

export interface PermissionRecord {
  id: number;
  key: string;
  name: string;
  group: string;
  description: string | null;
}

export interface UserWithAccess {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: string;
  roleId: number | null;
  assignedRole: RoleRecord | null;
  additionalRoles: RoleRecord[];
  directPermissions: string[];
  emailVerifiedAt: Date | null;
  googleId: string | null;
  metaId: string | null;
  avatarUrl: string | null;
  commissionPercent: number | null;
  payoutDetails: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionRecord {
  id: number;
  userId: number;
  userName?: string;
  userEmail?: string;
  sessionId: string;
  refreshTokenHash: string | null;
  refreshExpiresAt: Date | null;
  ipAddress: string | null;
  userAgent: string | null;
  deviceLabel: string | null;
  lastActiveAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface ApiTokenRecord {
  id: number;
  userId: number;
  name: string;
  tokenHash: string;
  abilities: string[];
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface PasswordResetRecord {
  id: number;
  userId: number;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface EmailVerificationRecord {
  id: number;
  userId: number;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface OAuthVerifiedProfile {
  provider: OAuthProviderKey;
  providerAccountId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  avatarUrl: string | null;
}

/**
 * Open/Closed extension point: implement this interface and register it in
 * AUTH_TOKENS.OAUTH_PROVIDERS to add any new OAuth 2.0 identity provider.
 */
export interface IOAuthProvider {
  readonly key: OAuthProviderKey;
  readonly displayName: string;
  isEnabled(): boolean;
  buildAuthorizationUrl(params: { state: string; codeChallenge: string }): string;
  exchangeCodeForProfile(params: { code: string; codeVerifier: string }): Promise<OAuthVerifiedProfile>;
}

export interface AccessTokenPayload {
  sub: number;
  sid: string;
  role: string;
  email: string;
}

export interface ITokenSigner {
  signAccessToken(payload: AccessTokenPayload, ttlSeconds: number): Promise<string>;
}

export interface IUserRepository {
  findById(id: number): Promise<UserWithAccess | null>;
  findByIds(ids: number[]): Promise<UserWithAccess[]>;
  findByEmail(email: string): Promise<UserWithAccess | null>;
  findByOAuthAccount(provider: OAuthProviderKey, providerAccountId: string): Promise<UserWithAccess | null>;
  create(input: {
    name: string;
    email: string;
    passwordHash: string;
    role: string;
    roleId: number | null;
    emailVerifiedAt?: Date | null;
    googleId?: string | null;
    metaId?: string | null;
    avatarUrl?: string | null;
  }): Promise<UserWithAccess>;
  updateProfile(
    id: number,
    input: { name?: string; avatarUrl?: string | null; payoutDetails?: string | null },
  ): Promise<UserWithAccess>;
  updatePassword(id: number, passwordHash: string): Promise<void>;
  markEmailVerified(id: number, verifiedAt: Date): Promise<UserWithAccess>;
  linkOAuthAccount(input: {
    userId: number;
    provider: OAuthProviderKey;
    providerAccountId: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    markVerified: boolean;
  }): Promise<UserWithAccess>;
  listPaginated(input: {
    page: number;
    limit: number;
    search?: string;
    role?: string;
  }): Promise<{ items: UserWithAccess[]; total: number }>;
  setRoles(userId: number, primaryRoleSlug: string, primaryRoleId: number, additionalRoleIds: number[]): Promise<UserWithAccess>;
  setDirectPermissions(userId: number, permissionIds: number[]): Promise<UserWithAccess>;
}

export interface IRoleRepository {
  syncCatalog(): Promise<void>;
  listPermissions(): Promise<PermissionRecord[]>;
  findPermissionsByKeys(keys: string[]): Promise<PermissionRecord[]>;
  listRoles(): Promise<RoleRecord[]>;
  findById(id: number): Promise<RoleRecord | null>;
  findBySlug(slug: string): Promise<RoleRecord | null>;
  findBySlugs(slugs: string[]): Promise<RoleRecord[]>;
  createRole(input: {
    name: string;
    slug: string;
    description: string | null;
    permissionIds: number[];
  }): Promise<RoleRecord>;
  updateRole(
    id: number,
    input: { name: string; description: string | null; permissionIds: number[] },
  ): Promise<RoleRecord>;
  deleteRole(id: number): Promise<void>;
}

export interface ISessionRepository {
  create(input: {
    userId: number;
    sessionId: string;
    refreshTokenHash: string;
    refreshExpiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
    deviceLabel: string;
  }): Promise<SessionRecord>;
  findBySessionId(sessionId: string): Promise<SessionRecord | null>;
  findById(id: number): Promise<SessionRecord | null>;
  findByRefreshTokenHash(hash: string): Promise<SessionRecord | null>;
  rotateRefreshToken(
    id: number,
    input: { refreshTokenHash: string; refreshExpiresAt: Date; ipAddress: string | null; lastActiveAt: Date },
  ): Promise<SessionRecord>;
  touch(sessionId: string, ipAddress: string | null, lastActiveAt: Date): Promise<void>;
  revokeByIds(ids: number[], revokedAt: Date): Promise<void>;
  revokeBySessionId(sessionId: string, revokedAt: Date): Promise<void>;
  findExcessActiveSessions(userId: number, keepLimit: number): Promise<SessionRecord[]>;
  findByUser(userId: number): Promise<SessionRecord[]>;
  revokeOthers(userId: number, exceptSessionId: string | null, revokedAt: Date): Promise<string[]>;
  listActivity(input: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
  }): Promise<{ items: SessionRecord[]; total: number }>;
}

export interface IApiTokenRepository {
  create(input: {
    userId: number;
    name: string;
    tokenHash: string;
    abilities: string[];
    expiresAt: Date | null;
  }): Promise<ApiTokenRecord>;
  findById(id: number): Promise<ApiTokenRecord | null>;
  listByUser(userId: number): Promise<ApiTokenRecord[]>;
  touchLastUsed(id: number, usedAt: Date): Promise<void>;
  deleteById(id: number): Promise<void>;
}

export interface IRecoveryTokenRepository {
  createPasswordReset(input: {
    userId: number;
    email: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  findValidPasswordReset(email: string, tokenHash: string): Promise<PasswordResetRecord | null>;
  markPasswordResetUsed(id: number, usedAt: Date): Promise<void>;
  createEmailVerification(input: {
    userId: number;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  findValidEmailVerification(tokenHash: string): Promise<EmailVerificationRecord | null>;
  markEmailVerificationUsed(id: number, usedAt: Date): Promise<void>;
}
