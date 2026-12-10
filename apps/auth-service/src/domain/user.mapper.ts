import {
  ALL_PERMISSION_KEYS,
  type ApiTokenDto,
  type RoleSummaryDto,
  type SessionDto,
  type UserDto,
} from '@lokshala/contracts';
import type { ApiTokenRecord, RoleRecord, SessionRecord, UserWithAccess } from './ports';

export function mapRoleToDto(role: RoleRecord): RoleSummaryDto {
  return {
    id: role.id,
    name: role.name,
    slug: role.slug,
    description: role.description ?? '',
    isSystem: role.isSystem,
    permissions: role.permissions,
    userCount: role.userCount,
  };
}

export function computeEffectivePermissions(user: UserWithAccess): string[] {
  const roleSlug = user.role || 'student';
  const hasAdminRole =
    roleSlug === 'admin' || user.additionalRoles.some((extra) => extra.slug === 'admin');

  if (hasAdminRole) {
    return [...ALL_PERMISSION_KEYS];
  }

  const perms = new Set<string>();
  for (const key of user.assignedRole?.permissions ?? []) {
    perms.add(key);
  }
  for (const role of user.additionalRoles) {
    for (const key of role.permissions) {
      perms.add(key);
    }
  }
  for (const key of user.directPermissions) {
    perms.add(key);
  }

  return [...perms].sort();
}

export function mapUserToDto(user: UserWithAccess): UserDto {
  const effectivePermissions = computeEffectivePermissions(user);
  const roleSlug = user.role || 'student';
  const canAccessStudio =
    roleSlug === 'admin' ||
    (user.assignedRole?.permissions.length ?? 0) > 0 ||
    user.additionalRoles.some((r) => r.slug === 'admin' || r.permissions.length > 0) ||
    effectivePermissions.includes('studio.access');

  const fallbackRoleName = roleSlug
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: roleSlug,
    roleName: user.assignedRole?.name ?? fallbackRoleName,
    additionalRoles: user.additionalRoles.map(mapRoleToDto),
    directPermissions: [...user.directPermissions].sort(),
    effectivePermissions,
    canAccessStudio,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : '',
    googleLinked: Boolean(user.googleId),
    metaLinked: Boolean(user.metaId),
    avatarUrl: user.avatarUrl ?? '',
    commissionPercent: user.commissionPercent ?? 0,
    payoutDetails: user.payoutDetails ?? '',
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function mapSessionToDto(session: SessionRecord): SessionDto {
  return {
    id: session.id,
    userId: session.userId,
    userName: session.userName ?? '',
    userEmail: session.userEmail ?? '',
    sessionId: session.sessionId,
    ipAddress: session.ipAddress ?? '',
    userAgent: session.userAgent ?? '',
    deviceLabel: session.deviceLabel ?? 'Web Browser on Device',
    lastActiveAt: session.lastActiveAt.toISOString(),
    revokedAt: session.revokedAt ? session.revokedAt.toISOString() : '',
    createdAt: session.createdAt.toISOString(),
  };
}

export function mapApiTokenToDto(token: ApiTokenRecord): ApiTokenDto {
  return {
    id: token.id,
    userId: token.userId,
    name: token.name,
    abilities: token.abilities,
    lastUsedAt: token.lastUsedAt ? token.lastUsedAt.toISOString() : '',
    expiresAt: token.expiresAt ? token.expiresAt.toISOString() : '',
    createdAt: token.createdAt.toISOString(),
  };
}
