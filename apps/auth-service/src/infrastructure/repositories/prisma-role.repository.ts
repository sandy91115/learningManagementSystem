import { Injectable } from '@nestjs/common';
import { CANONICAL_PERMISSIONS, DEFAULT_SYSTEM_ROLES } from '@lokshala/contracts';
import type { Prisma } from '../../../generated/prisma';
import type { IRoleRepository, PermissionRecord, RoleRecord } from '../../domain/ports';
import { PrismaService } from '../../prisma/prisma.service';

const roleInclude = {
  permissions: { include: { permission: { select: { key: true } } } },
  _count: { select: { primaryUsers: true, extraUsers: true } },
} satisfies Prisma.RoleInclude;

type PrismaRole = Prisma.RoleGetPayload<{ include: typeof roleInclude }>;

function toRoleRecord(role: PrismaRole): RoleRecord {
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

@Injectable()
export class PrismaRoleRepository implements IRoleRepository {
  constructor(private readonly prisma: PrismaService) {}

  async syncCatalog(): Promise<void> {
    const permissionIds = new Map<string, number>();

    for (const item of CANONICAL_PERMISSIONS) {
      const record = await this.prisma.permission.upsert({
        where: { key: item.key },
        update: { name: item.name, group: item.group, description: item.description },
        create: {
          key: item.key,
          name: item.name,
          group: item.group,
          description: item.description,
        },
      });
      permissionIds.set(record.key, record.id);
    }

    for (const def of DEFAULT_SYSTEM_ROLES) {
      const role = await this.prisma.role.upsert({
        where: { slug: def.slug },
        update: { isSystem: true },
        create: {
          slug: def.slug,
          name: def.name,
          description: def.description,
          isSystem: true,
        },
        include: { _count: { select: { permissions: true } } },
      });

      const shouldSync = def.slug === 'admin' || (def.slug === 'instructor' && role._count.permissions === 0);
      if (shouldSync) {
        await this.prisma.permissionRole.deleteMany({ where: { roleId: role.id } });
        const data = def.permissions
          .map((key) => permissionIds.get(key))
          .filter((id): id is number => id !== undefined)
          .map((permissionId) => ({ roleId: role.id, permissionId }));
        if (data.length > 0) {
          await this.prisma.permissionRole.createMany({ data, skipDuplicates: true });
        }
      }
    }
  }

  async listPermissions(): Promise<PermissionRecord[]> {
    return this.prisma.permission.findMany({ orderBy: { id: 'asc' } });
  }

  async findPermissionsByKeys(keys: string[]): Promise<PermissionRecord[]> {
    if (keys.length === 0) return [];
    return this.prisma.permission.findMany({ where: { key: { in: keys } } });
  }

  async listRoles(): Promise<RoleRecord[]> {
    const rows = await this.prisma.role.findMany({
      include: roleInclude,
      orderBy: { id: 'asc' },
    });
    return rows.map(toRoleRecord);
  }

  async findById(id: number): Promise<RoleRecord | null> {
    const row = await this.prisma.role.findUnique({ where: { id }, include: roleInclude });
    return row ? toRoleRecord(row) : null;
  }

  async findBySlug(slug: string): Promise<RoleRecord | null> {
    const row = await this.prisma.role.findUnique({ where: { slug }, include: roleInclude });
    return row ? toRoleRecord(row) : null;
  }

  async findBySlugs(slugs: string[]): Promise<RoleRecord[]> {
    if (slugs.length === 0) return [];
    const rows = await this.prisma.role.findMany({
      where: { slug: { in: slugs } },
      include: roleInclude,
    });
    return rows.map(toRoleRecord);
  }

  async createRole(input: {
    name: string;
    slug: string;
    description: string | null;
    permissionIds: number[];
  }): Promise<RoleRecord> {
    const created = await this.prisma.role.create({
      data: {
        name: input.name,
        slug: input.slug,
        description: input.description,
        isSystem: false,
        permissions: {
          createMany: {
            data: [...new Set(input.permissionIds)].map((permissionId) => ({ permissionId })),
            skipDuplicates: true,
          },
        },
      },
      include: roleInclude,
    });
    return toRoleRecord(created);
  }

  async updateRole(
    id: number,
    input: { name: string; description: string | null; permissionIds: number[] },
  ): Promise<RoleRecord> {
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.permissionRole.deleteMany({ where: { roleId: id } });
      const uniqueIds = [...new Set(input.permissionIds)];
      if (uniqueIds.length > 0) {
        await tx.permissionRole.createMany({
          data: uniqueIds.map((permissionId) => ({ roleId: id, permissionId })),
          skipDuplicates: true,
        });
      }
      return tx.role.update({
        where: { id },
        data: { name: input.name, description: input.description },
        include: roleInclude,
      });
    });
    return toRoleRecord(updated);
  }

  async deleteRole(id: number): Promise<void> {
    await this.prisma.role.delete({ where: { id } });
  }
}
