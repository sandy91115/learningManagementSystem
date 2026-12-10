import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { SessionDto } from '../../core/models/auth.models';
import { AdminRbacApi } from '../../core/services/admin-rbac.api';

@Component({
  selector: 'app-admin-logins',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Sales & Students · Security Audit</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Login Activity
          </h1>
          <p class="mt-1 text-sm text-slate-500">
            Total recorded sessions matching filter: <strong>{{ total() }}</strong>
          </p>
        </div>

        <form (ngSubmit)="load()" class="flex flex-wrap gap-2">
          <input type="search" [(ngModel)]="search" name="search" placeholder="User, IP, or device…" class="!w-52 !py-1.5 !text-xs" />
          <select [(ngModel)]="status" name="status" (change)="load()" class="!w-32 !py-1.5 !text-xs">
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="revoked">Revoked</option>
          </select>
          <button type="submit" class="btn-secondary !py-1.5 !text-xs">Filter</button>
        </form>
      </div>

      @if (error()) {
        <p class="text-xs text-rose-600">{{ error() }}</p>
      }

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Device</th>
              <th>IP Address</th>
              <th>Last Active</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (s of items(); track s.id) {
              <tr>
                <td>
                  <p class="font-semibold text-slate-900 dark:text-white">{{ s.userName }}</p>
                  <p class="text-xs text-slate-500">{{ s.userEmail }}</p>
                </td>
                <td class="text-xs font-medium">{{ s.deviceLabel }}</td>
                <td class="font-mono text-xs text-slate-500">{{ s.ipAddress || '—' }}</td>
                <td class="text-xs text-slate-500">{{ s.lastActiveAt | date: 'medium' }}</td>
                <td>
                  <span class="badge" [class]="s.revokedAt ? 'badge-muted' : 'badge-ok'">
                    {{ s.revokedAt ? 'Revoked' : 'Active' }}
                  </span>
                </td>
                <td class="text-right">
                  @if (!s.revokedAt) {
                    <button type="button" (click)="revoke(s.id)" class="btn-danger">Revoke</button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="text-center text-xs text-slate-500">No login records found.</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class AdminLoginsComponent implements OnInit {
  private readonly api = inject(AdminRbacApi);

  readonly items = signal<SessionDto[]>([]);
  readonly total = signal(0);
  readonly error = signal('');

  search = '';
  status = 'all';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const res = await this.api.listLoginActivity({
        page: 1,
        limit: 30,
        search: this.search,
        status: this.status,
      });
      this.items.set(res.items);
      this.total.set(res.total);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load login activity.'));
    }
  }

  async revoke(id: number): Promise<void> {
    try {
      await this.api.revokeLogin(id);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
