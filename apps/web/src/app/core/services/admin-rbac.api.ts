import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import type {
  PermissionGroupDto,
  RoleSummaryDto,
  SessionDto,
  UserDto,
} from '../models/auth.models';

@Injectable({ providedIn: 'root' })
export class AdminRbacApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/admin`;

  getPermissionsCatalog() {
    return firstValueFrom(
      this.http.get<{ groups: PermissionGroupDto[] }>(`${this.baseUrl}/permissions`),
    );
  }

  listRoles() {
    return firstValueFrom(this.http.get<{ roles: RoleSummaryDto[] }>(`${this.baseUrl}/roles`));
  }

  createRole(payload: { name: string; slug?: string; description?: string; permissions: string[] }) {
    return firstValueFrom(this.http.post<{ role: RoleSummaryDto }>(`${this.baseUrl}/roles`, payload));
  }

  updateRole(id: number, payload: { name: string; description?: string; permissions: string[] }) {
    return firstValueFrom(
      this.http.put<{ role: RoleSummaryDto }>(`${this.baseUrl}/roles/${id}`, payload),
    );
  }

  deleteRole(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.baseUrl}/roles/${id}`));
  }

  listUsers(query: { page?: number; limit?: number; search?: string; role?: string }) {
    let params = new HttpParams();
    if (query.page) params = params.set('page', query.page);
    if (query.limit) params = params.set('limit', query.limit);
    if (query.search) params = params.set('search', query.search);
    if (query.role) params = params.set('role', query.role);
    return firstValueFrom(
      this.http.get<{ items: UserDto[]; total: number; page: number; limit: number }>(
        `${this.baseUrl}/users`,
        { params },
      ),
    );
  }

  assignUserRoles(userId: number, payload: { primaryRoleSlug: string; additionalRoleSlugs: string[] }) {
    return firstValueFrom(
      this.http.put<{ user: UserDto }>(`${this.baseUrl}/users/${userId}/roles`, payload),
    );
  }

  updateUserPermissions(userId: number, permissions: string[]) {
    return firstValueFrom(
      this.http.put<{ user: UserDto }>(`${this.baseUrl}/users/${userId}/permissions`, {
        permissions,
      }),
    );
  }

  listLoginActivity(query: { page?: number; limit?: number; search?: string; status?: string }) {
    let params = new HttpParams();
    if (query.page) params = params.set('page', query.page);
    if (query.limit) params = params.set('limit', query.limit);
    if (query.search) params = params.set('search', query.search);
    if (query.status) params = params.set('status', query.status);
    return firstValueFrom(
      this.http.get<{ items: SessionDto[]; total: number; page: number; limit: number }>(
        `${this.baseUrl}/logins`,
        { params },
      ),
    );
  }

  revokeLogin(id: number) {
    return firstValueFrom(this.http.delete<{ message: string }>(`${this.baseUrl}/logins/${id}`));
  }
}
