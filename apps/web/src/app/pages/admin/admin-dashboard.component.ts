import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { SystemHealthResponse } from '../../core/models/auth.models';
import { AuthStore } from '../../core/services/auth.store';
import { HealthApi } from '../../core/services/health.api';

@Component({
  selector: 'app-admin-dashboard',
  imports: [RouterLink],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Workspace & Analytics</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Admin Studio Overview
        </h1>
        <p class="mt-1 text-sm text-slate-500">
          All 5 microservices (auth, course, learning, commerce, engagement) are live across isolated PostgreSQL 18 databases.
        </p>
      </div>

      <div class="grid gap-4 sm:grid-cols-3">
        <div class="panel">
          <p class="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Primary Role</p>
          <p class="mt-3 text-2xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            {{ auth.user()?.roleName }}
          </p>
        </div>
        <div class="panel">
          <p class="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Effective Permissions</p>
          <p class="mt-3 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {{ auth.user()?.effectivePermissions?.length ?? 0 }} / 29
          </p>
        </div>
        <div class="panel">
          <p class="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Healthy Microservices</p>
          <p class="mt-3 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {{ healthyCount() }} / {{ health()?.services?.length ?? 5 }}
          </p>
        </div>
      </div>

      <div class="grid gap-4 sm:grid-cols-3">
        @if (auth.hasPermission('statistics.view')) {
          <a routerLink="/admin/statistics" class="panel transition hover:border-violet-400">
            <span class="badge badge-ok">Live</span>
            <h2 class="mt-3 font-bold text-slate-900 dark:text-white">Statistics &amp; Reports</h2>
            <p class="mt-1 text-xs text-slate-500">
              Enrollment trends, revenue &amp; GST totals, lesson completion funnels, and CSV exports.
            </p>
          </a>
        }
        @if (auth.hasPermission('courses.manage')) {
          <a routerLink="/admin/courses" class="panel transition hover:border-violet-400">
            <span class="badge badge-ok">Live</span>
            <h2 class="mt-3 font-bold text-slate-900 dark:text-white">Course Studio</h2>
            <p class="mt-1 text-xs text-slate-500">
              Author courses, lessons, quizzes, AI outlines, live sessions, and announcements.
            </p>
          </a>
        }
        @if (auth.hasPermission('orders.manage')) {
          <a routerLink="/admin/orders" class="panel transition hover:border-violet-400">
            <span class="badge badge-ok">Live</span>
            <h2 class="mt-3 font-bold text-slate-900 dark:text-white">Orders &amp; Refunds</h2>
            <p class="mt-1 text-xs text-slate-500">
              Review GST tax invoices, approve manual orders, and trigger Razorpay/manual refunds.
            </p>
          </a>
        }
        @if (auth.hasPermission('roles.manage')) {
          <a routerLink="/admin/roles" class="panel transition hover:border-violet-400">
            <span class="badge badge-ok">Live</span>
            <h2 class="mt-3 font-bold text-slate-900 dark:text-white">Roles & Permissions</h2>
            <p class="mt-1 text-xs text-slate-500">
              Manage custom roles, primary/additional user roles, and direct 29-key permissions.
            </p>
          </a>
        }
        @if (auth.hasPermission('students.manage')) {
          <a routerLink="/admin/logins" class="panel transition hover:border-violet-400">
            <span class="badge badge-ok">Live</span>
            <h2 class="mt-3 font-bold text-slate-900 dark:text-white">Login Activity</h2>
            <p class="mt-1 text-xs text-slate-500">
              Inspect active & revoked sessions globally and disconnect compromised devices.
            </p>
          </a>
        }
        @if (auth.hasPermission('api_tokens.manage')) {
          <a routerLink="/admin/integrations" class="panel transition hover:border-violet-400">
            <span class="badge badge-ok">Live</span>
            <h2 class="mt-3 font-bold text-slate-900 dark:text-white">API Tokens</h2>
            <p class="mt-1 text-xs text-slate-500">
              Issue SHA-256 hashed scoped Bearer tokens (<code>id|secret</code>) for external integrations.
            </p>
          </a>
        }
      </div>

      @if (health(); as h) {
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Microservice</th>
                <th>Status</th>
                <th>PostgreSQL</th>
                <th>Redis</th>
                <th>RabbitMQ</th>
              </tr>
            </thead>
            <tbody>
              @for (s of h.services; track s.service) {
                <tr>
                  <td class="font-semibold text-slate-900 dark:text-white">{{ s.service }}</td>
                  <td>
                    <span class="badge" [class]="s.status === 'ok' ? 'badge-ok' : s.status === 'degraded' ? 'badge-warn' : 'badge-down'">
                      {{ s.status }}
                    </span>
                  </td>
                  <td class="text-xs">{{ s.database }}</td>
                  <td class="text-xs">{{ s.redis }}</td>
                  <td class="text-xs">{{ s.rabbitmq }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </div>
  `,
})
export class AdminDashboardComponent implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly healthApi = inject(HealthApi);

  readonly health = signal<SystemHealthResponse | null>(null);
  readonly healthyCount = signal(0);

  async ngOnInit(): Promise<void> {
    try {
      const res = await this.healthApi.check();
      this.health.set(res);
      this.healthyCount.set(res.services.filter((s) => s.status === 'ok').length);
    } catch {
      this.health.set(null);
    }
  }
}
