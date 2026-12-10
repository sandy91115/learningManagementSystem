import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { ApiTokenDto } from '../../core/models/auth.models';
import { AccountApi } from '../../core/services/account.api';

@Component({
  selector: 'app-admin-api-tokens',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">System & Setup · REST API v1</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Personal Access Tokens
        </h1>
        <p class="mt-1 text-sm text-slate-500">
          Tokens use SHA-256 hashed <code>id|secret</code> credentials with scoped abilities for CRM / Zapier / ERP clients.
        </p>
      </div>

      @if (plainTextToken()) {
        <div class="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <p class="font-bold">Copy your new token now — it will not be shown again:</p>
          <p class="mt-2 break-all rounded-lg bg-white p-2.5 font-mono text-[12px] text-slate-900 dark:bg-slate-900 dark:text-emerald-200">
            {{ plainTextToken() }}
          </p>
        </div>
      }
      @if (error()) {
        <p class="text-xs text-rose-600">{{ error() }}</p>
      }

      <form (ngSubmit)="create()" class="panel space-y-4">
        <h2 class="text-base font-bold text-slate-900 dark:text-white">Issue New Token</h2>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="field-label">
            Token name
            <input type="text" [(ngModel)]="name" name="name" required placeholder="Zapier Enrollment Hook" />
          </label>
          <div class="field-label">
            <span>Scopes</span>
            <div class="flex flex-wrap gap-2 pt-1">
              @for (scope of allScopes; track scope) {
                <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700">
                  <input
                    type="checkbox"
                    [checked]="selectedScopes().has(scope)"
                    (change)="toggleScope(scope)"
                  />
                  <code>{{ scope }}</code>
                </label>
              }
            </div>
          </div>
        </div>
        <button type="submit" [disabled]="busy()" class="btn-primary">
          {{ busy() ? 'Issuing…' : 'Create API token' }}
        </button>
      </form>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Abilities</th>
              <th>Last Used</th>
              <th>Created</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (t of tokens(); track t.id) {
              <tr>
                <td class="font-semibold text-slate-900 dark:text-white">{{ t.name }}</td>
                <td class="space-x-1">
                  @for (a of t.abilities; track a) {
                    <span class="badge badge-violet">{{ a }}</span>
                  }
                </td>
                <td class="text-xs text-slate-500">
                  {{ t.lastUsedAt ? (t.lastUsedAt | date: 'medium') : 'Never' }}
                </td>
                <td class="text-xs text-slate-500">{{ t.createdAt | date: 'mediumDate' }}</td>
                <td class="text-right">
                  <button type="button" (click)="revoke(t.id)" class="btn-danger">Revoke</button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="text-center text-xs text-slate-500">No API tokens created yet.</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class AdminApiTokensComponent implements OnInit {
  private readonly api = inject(AccountApi);
  readonly allScopes = ['*', 'learning:read', 'learning:write', 'admin:read', 'admin:write'];

  readonly tokens = signal<ApiTokenDto[]>([]);
  readonly selectedScopes = signal<Set<string>>(new Set(['learning:read']));
  readonly plainTextToken = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  name = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      const res = await this.api.listApiTokens();
      this.tokens.set(res.tokens);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  toggleScope(scope: string): void {
    const next = new Set(this.selectedScopes());
    if (next.has(scope)) next.delete(scope);
    else next.add(scope);
    this.selectedScopes.set(next);
  }

  async create(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.plainTextToken.set('');
    try {
      const res = await this.api.createApiToken({
        name: this.name,
        abilities: [...this.selectedScopes()],
      });
      this.plainTextToken.set(res.plainText);
      this.name = '';
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.busy.set(false);
    }
  }

  async revoke(id: number): Promise<void> {
    try {
      await this.api.revokeApiToken(id);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
