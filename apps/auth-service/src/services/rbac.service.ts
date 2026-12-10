import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  COMMON_TOKENS,
  DomainException,
  type ICachePort,
  type IEventBusPort,
} from '@lokshala/common';
import {
  ALL_PERMISSION_KEYS,
  EVENT_ROUTING_KEYS,
  type AssignUserRolesRequest,
  type CreateRoleRequest,
  type ListUsersRequest,
  type MessageResponse,
  type PaginatedUsersResponse,
  type PermissionGroupDto,
  type PermissionsCatalogResponse,
  type RoleIdRequest,
  type RoleResponse,
  type RolesResponse,
  type UpdateRoleRequest,
  type UpdateUserPermissionsRequest,
  type UserResponse,
} from '@lokshala/contracts';
import { AUTH_TOKENS } from '../auth.tokens';
import type { IRoleRepository, IUserRepository, RoleRecord } from '../domain/ports';
import { mapRoleToDto, mapUserToDto } from '../domain/user.mapper';

const ROLES_CACHE_KEY = 'rbac:roles:v1';
const ROLES_CACHE_TTL = 300;
const VALID_PERMISSION_SET = new Set<string>(ALL_PERMISSION_KEYS);

@Injectable()
export class RbacService implements OnModuleInit {
  private readonly logger = new Logger(RbacService.name);

  constructor(
    @Inject(AUTH_TOKENS.ROLE_REPOSITORY) private readonly roles: IRoleRepository,
    @Inject(AUTH_TOKENS.USER_REPOSITORY) private readonly users: IUserRepository,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.roles.syncCatalog();
      await this.invalidateRolesCache();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Deferred RBAC catalog sync (${msg}).`);
    }
  }

  async resolveDefaultStudentRoleId(): Promise<number | null> {
    const all = await this.getCachedRoles();
    return all.find((r) => r.slug === 'student')?.id ?? null;
  }

  async listPermissionsCatalog(): Promise<PermissionsCatalogResponse> {
    const permissions = await this.roles.listPermissions();
    const byGroup = new Map<string, PermissionGroupDto>();

    for (const perm of permissions) {
      let group = byGroup.get(perm.group);
      if (!group) {
        group = { group: perm.group, permissions: [] };
        byGroup.set(perm.group, group);
      }
      group.permissions.push({
        id: perm.id,
        key: perm.key,
        name: perm.name,
        group: perm.group,
        description: perm.description ?? '',
      });
    }

    return { groups: [...byGroup.values()] };
  }

  async listRoles(): Promise<RolesResponse> {
    const all = await this.getCachedRoles();
    return { roles: all.map(mapRoleToDto) };
  }

  async createRole(req: CreateRoleRequest): Promise<RoleResponse> {
    const name = req.name.trim();
    const slug = this.normalizeSlug(req.slug || name);
    if (!name || !slug) {
      throw DomainException.invalidArgument('Role name and slug are required.');
    }

    const existing = await this.roles.findBySlug(slug);
    if (existing) {
      throw DomainException.alreadyExists(`Role slug "${slug}" already exists.`);
    }

    const permissionIds = await this.resolvePermissionIds(req.permissions ?? []);
    const created = await this.roles.createRole({
      name,
      slug,
      description: req.description?.trim() || null,
      permissionIds,
    });

    await this.invalidateRolesCache();
    await this.eventBus.publish(EVENT_ROUTING_KEYS.ROLE_UPDATED, {
      roleId: created.id,
      slug: created.slug,
      action: 'created',
    });

    return { role: mapRoleToDto(created) };
  }

  async updateRole(req: UpdateRoleRequest): Promise<RoleResponse> {
    const existing = await this.roles.findById(req.roleId);
    if (!existing) {
      throw DomainException.notFound('Role not found.');
    }

    const name = req.name.trim() || existing.name;
    const requestedKeys =
      existing.slug === 'admin' ? [...ALL_PERMISSION_KEYS] : (req.permissions ?? []);
    const permissionIds = await this.resolvePermissionIds(requestedKeys);

    const updated = await this.roles.updateRole(existing.id, {
      name,
      description: req.description?.trim() || null,
      permissionIds,
    });

    await this.invalidateRolesCache();
    await this.eventBus.publish(EVENT_ROUTING_KEYS.ROLE_UPDATED, {
      roleId: updated.id,
      slug: updated.slug,
      action: 'updated',
    });

    return { role: mapRoleToDto(updated) };
  }

  async deleteRole(req: RoleIdRequest): Promise<MessageResponse> {
    const existing = await this.roles.findById(req.roleId);
    if (!existing) {
      throw DomainException.notFound('Role not found.');
    }
    if (existing.isSystem) {
      throw DomainException.failedPrecondition('Built-in system roles cannot be deleted.');
    }
    if (existing.userCount > 0) {
      throw DomainException.failedPrecondition(
        'Reassign users away from this role before deleting it.',
      );
    }

    await this.roles.deleteRole(existing.id);
    await this.invalidateRolesCache();
    await this.eventBus.publish(EVENT_ROUTING_KEYS.ROLE_UPDATED, {
      roleId: existing.id,
      slug: existing.slug,
      action: 'deleted',
    });

    return { success: true, message: `Role "${existing.name}" deleted.` };
  }

  async listUsers(req: ListUsersRequest): Promise<PaginatedUsersResponse> {
    const page = Math.max(1, req.page || 1);
    const limit = Math.min(100, Math.max(1, req.limit || 20));
    const result = await this.users.listPaginated({
      page,
      limit,
      search: req.search,
      role: req.role,
    });
    return {
      items: result.items.map(mapUserToDto),
      total: result.total,
      page,
      limit,
    };
  }

  async getUsersByIds(userIds: number[]) {
    const rows = await this.users.findByIds(userIds ?? []);
    return { users: rows.map(mapUserToDto) };
  }

  async getUserByEmail(email: string) {
    const clean = (email ?? '').trim().toLowerCase();
    if (!clean) return { found: false };
    const user = await this.users.findByEmail(clean);
    return user ? { found: true, user: mapUserToDto(user) } : { found: false };
  }

  async assignUserRoles(req: AssignUserRolesRequest): Promise<UserResponse> {
    const user = await this.users.findById(req.userId);
    if (!user) {
      throw DomainException.notFound('User not found.');
    }

    const primarySlug = req.primaryRoleSlug.trim();
    const primaryRole = await this.roles.findBySlug(primarySlug);
    if (!primaryRole) {
      throw DomainException.invalidArgument(`Unknown primary role "${primarySlug}".`);
    }

    const extraSlugs = [...new Set((req.additionalRoleSlugs ?? []).map((s) => s.trim()).filter(Boolean))].filter(
      (slug) => slug !== primarySlug,
    );
    const extraRoles = await this.roles.findBySlugs(extraSlugs);
    if (extraRoles.length !== extraSlugs.length) {
      throw DomainException.invalidArgument('One or more additional role slugs are invalid.');
    }

    const updated = await this.users.setRoles(
      user.id,
      primaryRole.slug,
      primaryRole.id,
      extraRoles.map((r) => r.id),
    );
    await this.invalidateRolesCache();

    return { user: mapUserToDto(updated) };
  }

  async updateUserPermissions(req: UpdateUserPermissionsRequest): Promise<UserResponse> {
    const user = await this.users.findById(req.userId);
    if (!user) {
      throw DomainException.notFound('User not found.');
    }

    const permissionIds = await this.resolvePermissionIds(req.permissions ?? []);
    const updated = await this.users.setDirectPermissions(user.id, permissionIds);
    return { user: mapUserToDto(updated) };
  }

  private async resolvePermissionIds(keys: string[]): Promise<number[]> {
    const unique = [...new Set(keys.map((k) => k.trim()).filter(Boolean))];
    const invalid = unique.filter((k) => !VALID_PERMISSION_SET.has(k));
    if (invalid.length > 0) {
      throw DomainException.invalidArgument(`Invalid permission keys: ${invalid.join(', ')}`);
    }
    if (unique.length === 0) return [];
    const records = await this.roles.findPermissionsByKeys(unique);
    return records.map((r) => r.id);
  }

  private async getCachedRoles(): Promise<RoleRecord[]> {
    const cached = await this.cache.get<RoleRecord[]>(ROLES_CACHE_KEY);
    if (cached && cached.length > 0) {
      return cached;
    }
    const fresh = await this.roles.listRoles();
    if (fresh.length > 0) {
      await this.cache.set(ROLES_CACHE_KEY, fresh, ROLES_CACHE_TTL);
    }
    return fresh;
  }

  private async invalidateRolesCache(): Promise<void> {
    await this.cache.del(ROLES_CACHE_KEY);
  }

  private normalizeSlug(raw: string): string {
    return raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80);
  }
}
