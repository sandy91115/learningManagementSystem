import { Injectable } from '@nestjs/common';
import type { OAuthProviderKey } from '@lokshala/contracts';
import type { Prisma } from '../../../generated/prisma';
import type { IUserRepository, RoleRecord, UserWithAccess } from '../../domain/ports';
import { PrismaService } from '../../prisma/prisma.service';

const userAccessInclude = {
  assignedRole: {
    include: {
      permissions: { include: { permission: { select: { key: true } } } },
      _count: { select: { primaryUsers: true, extraUsers: true } },
    },
  },
  additionalRoles: {
    include: {
      role: {
        include: {
          permissions: { include: { permission: { select: { key: true } } } },
          _count: { select: { primaryUsers: true, extraUsers: true } },
        },
      },
    },
  },
  directPermissions: {
    include: { permission: { select: { key: true } } },
  },
} satisfies Prisma.UserInclude;

type PrismaUserWithAccess = Prisma.UserGetPayload<{ include: typeof userAccessInclude }>;
type PrismaRoleIncluded = NonNullable<PrismaUserWithAccess['assignedRole']>;

function toRoleRecord(role: PrismaRoleIncluded): RoleRecord {
  return {
    id: role.id,
    name: role.name,
    slug: role.slug,
    description: role.description,
    isSystem: role.isSystem,
    permissions: role.permissions.map((p) => p.permission.key).sort(),
    userCount: role._count.primaryUsers + role._count.extraUsers,
  };
}

function toUserWithAccess(user: PrismaUserWithAccess): UserWithAccess {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    passwordHash: user.passwordHash,
    role: user.role,
    roleId: user.roleId,
    assignedRole: user.assignedRole ? toRoleRecord(user.assignedRole) : null,
    additionalRoles: user.additionalRoles.map((ru) => toRoleRecord(ru.role)),
    directPermissions: user.directPermissions.map((pu) => pu.permission.key),
    emailVerifiedAt: user.emailVerifiedAt,
    googleId: user.googleId,
    metaId: user.metaId,
    avatarUrl: user.avatarUrl,
    commissionPercent: user.commissionPercent,
    payoutDetails: user.payoutDetails,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

@Injectable()
export class PrismaUserRepository implements IUserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: number): Promise<UserWithAccess | null> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: userAccessInclude,
    });
    return user ? toUserWithAccess(user) : null;
  }

  async findByIds(ids: number[]): Promise<UserWithAccess[]> {
    const unique = [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
    if (unique.length === 0) return [];
    const rows = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      include: userAccessInclude,
    });
    return rows.map(toUserWithAccess);
  }

  async findByEmail(email: string): Promise<UserWithAccess | null> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: userAccessInclude,
    });
    return user ? toUserWithAccess(user) : null;
  }

  async findByOAuthAccount(
    provider: OAuthProviderKey,
    providerAccountId: string,
  ): Promise<UserWithAccess | null> {
    const linked = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: { provider, providerAccountId },
      },
      include: { user: { include: userAccessInclude } },
    });
    if (linked) {
      return toUserWithAccess(linked.user);
    }

    const where: Prisma.UserWhereUniqueInput =
      provider === 'google' ? { googleId: providerAccountId } : { metaId: providerAccountId };
    const legacyMatch = await this.prisma.user.findUnique({
      where,
      include: userAccessInclude,
    });
    return legacyMatch ? toUserWithAccess(legacyMatch) : null;
  }

  async create(input: {
    name: string;
    email: string;
    passwordHash: string;
    role: string;
    roleId: number | null;
    emailVerifiedAt?: Date | null;
    googleId?: string | null;
    metaId?: string | null;
    avatarUrl?: string | null;
  }): Promise<UserWithAccess> {
    const user = await this.prisma.user.create({
      data: {
        name: input.name,
        email: input.email.toLowerCase().trim(),
        passwordHash: input.passwordHash,
        role: input.role,
        roleId: input.roleId,
        emailVerifiedAt: input.emailVerifiedAt ?? null,
        googleId: input.googleId ?? null,
        metaId: input.metaId ?? null,
        avatarUrl: input.avatarUrl ?? null,
      },
      include: userAccessInclude,
    });
    return toUserWithAccess(user);
  }

  async updateProfile(
    id: number,
    input: { name?: string; avatarUrl?: string | null; payoutDetails?: string | null },
  ): Promise<UserWithAccess> {
    const user = await this.prisma.user.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl } : {}),
        ...(input.payoutDetails !== undefined ? { payoutDetails: input.payoutDetails } : {}),
      },
      include: userAccessInclude,
    });
    return toUserWithAccess(user);
  }

  async updatePassword(id: number, passwordHash: string): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash },
    });
  }

  async markEmailVerified(id: number, verifiedAt: Date): Promise<UserWithAccess> {
    const user = await this.prisma.user.update({
      where: { id },
      data: { emailVerifiedAt: verifiedAt },
      include: userAccessInclude,
    });
    return toUserWithAccess(user);
  }

  async linkOAuthAccount(input: {
    userId: number;
    provider: OAuthProviderKey;
    providerAccountId: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    markVerified: boolean;
  }): Promise<UserWithAccess> {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.oAuthAccount.upsert({
        where: {
          provider_providerAccountId: {
            provider: input.provider,
            providerAccountId: input.providerAccountId,
          },
        },
        update: {
          email: input.email,
          displayName: input.displayName,
          avatarUrl: input.avatarUrl,
        },
        create: {
          userId: input.userId,
          provider: input.provider,
          providerAccountId: input.providerAccountId,
          email: input.email,
          displayName: input.displayName,
          avatarUrl: input.avatarUrl,
        },
      });

      const existing = await tx.user.findUniqueOrThrow({ where: { id: input.userId } });
      const patch: Prisma.UserUpdateInput = {};
      if (input.provider === 'google' && !existing.googleId) {
        patch.googleId = input.providerAccountId;
      }
      if (input.provider === 'meta' && !existing.metaId) {
        patch.metaId = input.providerAccountId;
      }
      if (input.markVerified && !existing.emailVerifiedAt) {
        patch.emailVerifiedAt = new Date();
      }
      if (input.avatarUrl && !existing.avatarUrl) {
        patch.avatarUrl = input.avatarUrl;
      }

      return tx.user.update({
        where: { id: input.userId },
        data: patch,
        include: userAccessInclude,
      });
    });

    return toUserWithAccess(updated);
  }

  async listPaginated(input: {
    page: number;
    limit: number;
    search?: string;
    role?: string;
  }): Promise<{ items: UserWithAccess[]; total: number }> {
    const where: Prisma.UserWhereInput = {};
    const search = input.search?.trim();
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    const role = input.role?.trim();
    if (role && role !== 'all') {
      where.AND = [
        {
          OR: [{ role }, { additionalRoles: { some: { role: { slug: role } } } }],
        },
      ];
    }

    const skip = (Math.max(1, input.page) - 1) * input.limit;
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: userAccessInclude,
        orderBy: { id: 'desc' },
        skip,
        take: input.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items: rows.map(toUserWithAccess), total };
  }

  async setRoles(
    userId: number,
    primaryRoleSlug: string,
    primaryRoleId: number,
    additionalRoleIds: number[],
  ): Promise<UserWithAccess> {
    const uniqueExtraIds = [...new Set(additionalRoleIds.filter((id) => id !== primaryRoleId))];
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.roleUser.deleteMany({ where: { userId } });
      if (uniqueExtraIds.length > 0) {
        await tx.roleUser.createMany({
          data: uniqueExtraIds.map((roleId) => ({ userId, roleId })),
          skipDuplicates: true,
        });
      }
      return tx.user.update({
        where: { id: userId },
        data: { role: primaryRoleSlug, roleId: primaryRoleId },
        include: userAccessInclude,
      });
    });
    return toUserWithAccess(updated);
  }

  async setDirectPermissions(userId: number, permissionIds: number[]): Promise<UserWithAccess> {
    const uniqueIds = [...new Set(permissionIds)];
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.permissionUser.deleteMany({ where: { userId } });
      if (uniqueIds.length > 0) {
        await tx.permissionUser.createMany({
          data: uniqueIds.map((permissionId) => ({ userId, permissionId })),
          skipDuplicates: true,
        });
      }
      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: userAccessInclude,
      });
    });
    return toUserWithAccess(updated);
  }
}
