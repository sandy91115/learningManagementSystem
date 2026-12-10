import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { PermissionGroupDto, RoleSummaryDto, UserDto } from '../../core/models/auth.models';
import { AdminRbacApi } from '../../core/services/admin-rbac.api';

@Component({
  selector: 'app-admin-roles',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">System & Setup · auth-service</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Roles & Permissions
          </h1>
          <p class="mt-1 text-sm text-slate-500">
            All 29 canonical Lokshala permissions synced to <code>lms_auth</code> and cached in Redis.
          </p>
        </div>
        <button type="button" (click)="resetRoleForm()" class="btn-secondary !text-xs">
          + New custom role
        </button>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {{ notice() }}
        </div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {{ error() }}
        </div>
      }

      <div class="grid gap-6 lg:grid-cols-12">
        <div class="space-y-3 lg:col-span-5">
          @for (role of roles(); track role.id) {
            <div
              class="panel !p-4 transition"
              [class]="editingRoleId() === role.id ? 'border-violet-500 ring-2 ring-violet-100 dark:ring-violet-900/40' : ''"
            >
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="flex items-center gap-2">
                    <h2 class="font-bold text-slate-900 dark:text-white">{{ role.name }}</h2>
                    @if (role.isSystem) {
                      <span class="badge badge-violet">System</span>
                    }
                  </div>
                  <p class="mt-0.5 text-xs text-slate-500">
                    <code>{{ role.slug }}</code> · {{ role.permissions.length }} permissions · {{ role.userCount }} user(s)
                  </p>
                </div>
                <div class="flex gap-1.5">
                  <button type="button" (click)="editRole(role)" class="btn-secondary !px-2.5 !py-1 !text-xs">
                    Edit
                  </button>
                  @if (!role.isSystem) {
                    <button type="button" (click)="removeRole(role)" class="btn-danger !px-2.5 !py-1">
                      Delete
                    </button>
                  }
                </div>
              </div>
              @if (role.description) {
                <p class="mt-2 text-xs text-slate-600 dark:text-slate-300">{{ role.description }}</p>
              }
            </div>
          }
        </div>

        <form (ngSubmit)="saveRole()" class="panel space-y-4 lg:col-span-7">
          <h2 class="text-base font-bold text-slate-900 dark:text-white">
            {{ editingRoleId() ? 'Edit Role' : 'Create Custom Role' }}
          </h2>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="field-label">
              Display name
              <input type="text" [(ngModel)]="roleName" name="roleName" required placeholder="Teaching Assistant" />
            </label>
            <label class="field-label">
              Slug
              <input
                type="text"
                [(ngModel)]="roleSlug"
                name="roleSlug"
                [disabled]="editingRoleId() !== null"
                placeholder="teaching-assistant"
              />
            </label>
            <label class="field-label sm:col-span-2">
              Description
              <input type="text" [(ngModel)]="roleDescription" name="roleDescription" placeholder="Short summary of responsibilities" />
            </label>
          </div>

          <div class="max-h-80 space-y-4 overflow-y-auto rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            @for (group of catalog(); track group.group) {
              <div>
                <p class="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-violet-600 dark:text-violet-400">
                  {{ group.group }}
                </p>
                <div class="grid gap-2 sm:grid-cols-2">
                  @for (perm of group.permissions; track perm.key) {
                    <label class="flex items-start gap-2 rounded-lg p-1.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <input
                        type="checkbox"
                        [checked]="selectedPermissions().has(perm.key)"
                        (change)="toggleRolePermission(perm.key)"
                        class="mt-0.5"
                      />
                      <span>
                        <span class="block font-semibold text-slate-800 dark:text-slate-100">{{ perm.name }}</span>
                        <span class="block text-[11px] text-slate-500">{{ perm.key }}</span>
                      </span>
                    </label>
                  }
                </div>
              </div>
            }
          </div>

          <button type="submit" [disabled]="saving()" class="btn-primary">
            {{ saving() ? 'Saving…' : editingRoleId() ? 'Save role changes' : 'Create role' }}
          </button>
        </form>
      </div>

      <div class="panel space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900 dark:text-white">User Role Assignments</h2>
            <p class="text-xs text-slate-500">Assign a user's primary role across the identity database.</p>
          </div>
          <form (ngSubmit)="loadUsers()" class="flex gap-2">
            <input type="search" [(ngModel)]="userSearch" name="userSearch" placeholder="Search name or email…" class="!w-56 !py-1.5 !text-xs" />
            <button type="submit" class="btn-secondary !py-1.5 !text-xs">Search</button>
          </form>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Providers</th>
                <th>Primary Role</th>
                <th>Effective Perms</th>
              </tr>
            </thead>
            <tbody>
              @for (u of users(); track u.id) {
                <tr>
                  <td>
                    <p class="font-semibold text-slate-900 dark:text-white">{{ u.name }}</p>
                    <p class="text-xs text-slate-500">{{ u.email }}</p>
                  </td>
                  <td class="space-x-1">
                    @if (u.googleLinked) { <span class="badge badge-violet">Google</span> }
                    @if (u.metaLinked) { <span class="badge badge-violet">Meta</span> }
                    @if (!u.googleLinked && !u.metaLinked) { <span class="badge badge-muted">Email</span> }
                  </td>
                  <td>
                    <select
                      [ngModel]="u.role"
                      (ngModelChange)="changePrimaryRole(u, $event)"
                      class="!w-44 !py-1.5 !text-xs"
                    >
                      @for (r of roles(); track r.id) {
                        <option [value]="r.slug">{{ r.name }}</option>
                      }
                    </select>
                  </td>
                  <td class="text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                    {{ u.effectivePermissions.length }}
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="4" class="text-center text-xs text-slate-500">No users found.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class AdminRolesComponent implements OnInit {
  private readonly api = inject(AdminRbacApi);

  readonly catalog = signal<PermissionGroupDto[]>([]);
  readonly roles = signal<RoleSummaryDto[]>([]);
  readonly users = signal<UserDto[]>([]);
  readonly editingRoleId = signal<number | null>(null);
  readonly selectedPermissions = signal<Set<string>>(new Set());
  readonly saving = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  roleName = '';
  roleSlug = '';
  roleDescription = '';
  userSearch = '';

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadRbac(), this.loadUsers()]);
  }

  async loadRbac(): Promise<void> {
    try {
      const [cat, roleRes] = await Promise.all([this.api.getPermissionsCatalog(), this.api.listRoles()]);
      this.catalog.set(cat.groups);
      this.roles.set(roleRes.roles);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load roles.'));
    }
  }

  async loadUsers(): Promise<void> {
    try {
      const res = await this.api.listUsers({ page: 1, limit: 25, search: this.userSearch });
      this.users.set(res.items);
    } catch {
      this.users.set([]);
    }
  }

  editRole(role: RoleSummaryDto): void {
    this.editingRoleId.set(role.id);
    this.roleName = role.name;
    this.roleSlug = role.slug;
    this.roleDescription = role.description;
    this.selectedPermissions.set(new Set(role.permissions));
    this.notice.set('');
    this.error.set('');
  }

  resetRoleForm(): void {
    this.editingRoleId.set(null);
    this.roleName = '';
    this.roleSlug = '';
    this.roleDescription = '';
    this.selectedPermissions.set(new Set());
  }

  toggleRolePermission(key: string): void {
    const next = new Set(this.selectedPermissions());
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this.selectedPermissions.set(next);
  }

  async saveRole(): Promise<void> {
    this.saving.set(true);
    this.notice.set('');
    this.error.set('');
    const permissions = [...this.selectedPermissions()];
    try {
      const id = this.editingRoleId();
      if (id !== null) {
        await this.api.updateRole(id, {
          name: this.roleName,
          description: this.roleDescription,
          permissions,
        });
        this.notice.set('Role updated and Redis RBAC cache invalidated.');
      } else {
        await this.api.createRole({
          name: this.roleName,
          slug: this.roleSlug || undefined,
          description: this.roleDescription || undefined,
          permissions,
        });
        this.notice.set('Custom role created.');
        this.resetRoleForm();
      }
      await this.loadRbac();
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.saving.set(false);
    }
  }

  async removeRole(role: RoleSummaryDto): Promise<void> {
    this.notice.set('');
    this.error.set('');
    try {
      const res = await this.api.deleteRole(role.id);
      this.notice.set(res.message);
      if (this.editingRoleId() === role.id) this.resetRoleForm();
      await this.loadRbac();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async changePrimaryRole(user: UserDto, primaryRoleSlug: string): Promise<void> {
    this.notice.set('');
    this.error.set('');
    try {
      await this.api.assignUserRoles(user.id, {
        primaryRoleSlug,
        additionalRoleSlugs: user.additionalRoles.map((r) => r.slug).filter((s) => s !== primaryRoleSlug),
      });
      this.notice.set(`Updated ${user.name}'s primary role to ${primaryRoleSlug}.`);
      await Promise.all([this.loadUsers(), this.loadRbac()]);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
