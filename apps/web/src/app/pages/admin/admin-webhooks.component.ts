import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import { EngagementApi } from '../../core/services/engagement.api';

@Component({
  selector: 'app-admin-webhooks',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Event Integrations</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Outbound Webhooks
        </h1>
        <p class="mt-1 text-xs text-slate-500">
          Every delivery is signed with HMAC-SHA256 in the <code>X-Lokshala-Signature</code> header (<code>sha256=&lt;hex&gt;</code>) and SSRF-checked against private networks.
        </p>
      </div>

      @if (revealedSecret()) {
        <div class="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <p class="font-bold">Copy your signing secret now (shown once):</p>
          <code class="mt-1 block break-all rounded bg-white/80 px-3 py-2 font-mono dark:bg-slate-950">{{ revealedSecret() }}</code>
        </div>
      }
      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      <form (ngSubmit)="create()" class="panel space-y-4">
        <h2 class="text-sm font-bold">Register Webhook Endpoint</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="field-label">
            Name
            <input type="text" [(ngModel)]="draft.name" name="name" required placeholder="e.g. CRM Sync" />
          </label>
          <label class="field-label">
            Destination URL (public https://)
            <input type="url" [(ngModel)]="draft.url" name="url" required placeholder="https://example.com/webhooks/lokshala" />
          </label>
        </div>
        <div class="space-y-1.5">
          <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Subscribed domain events</p>
          <div class="flex flex-wrap gap-2">
            @for (ev of availableEvents(); track ev) {
              <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">
                <input type="checkbox" [checked]="selectedEvents.has(ev)" (change)="toggleEvent(ev)" />
                <code>{{ ev }}</code>
              </label>
            }
          </div>
        </div>
        <button type="submit" [disabled]="saving()" class="btn-primary !text-xs">
          {{ saving() ? 'Creating…' : '+ Create endpoint' }}
        </button>
      </form>

      <section class="panel space-y-3">
        <h2 class="text-sm font-bold">Configured Endpoints</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th>Secret</th>
                <th>Events</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (ep of endpoints(); track ep.id) {
                <tr>
                  <td>
                    <p class="font-semibold">{{ ep.name }}</p>
                    <p class="truncate text-[11px] font-mono text-slate-500 max-w-xs">{{ ep.url }}</p>
                  </td>
                  <td class="font-mono text-xs text-slate-500">{{ ep.secretPreview }}</td>
                  <td class="text-[11px]">{{ ep.events.join(', ') }}</td>
                  <td><span class="badge" [class]="ep.active ? 'badge-ok' : 'badge-muted'">{{ ep.active ? 'active' : 'paused' }}</span></td>
                  <td class="space-x-1.5 text-right whitespace-nowrap">
                    <button type="button" (click)="test(ep.id)" class="btn-secondary !px-2 !py-1 !text-[11px]">Test</button>
                    <button type="button" (click)="rotate(ep.id)" class="btn-secondary !px-2 !py-1 !text-[11px]">Rotate</button>
                    <button type="button" (click)="toggle(ep)" class="btn-secondary !px-2 !py-1 !text-[11px]">{{ ep.active ? 'Pause' : 'Enable' }}</button>
                    <button type="button" (click)="remove(ep.id)" class="btn-danger">Delete</button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="py-6 text-center text-xs text-slate-500">No outbound webhook endpoints yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel space-y-3">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-bold">Recent Deliveries</h2>
          <button type="button" (click)="load()" class="btn-secondary !px-2.5 !py-1 !text-[11px]">Refresh</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Endpoint</th>
                <th>Event</th>
                <th>HTTP</th>
                <th>Time</th>
                <th class="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              @for (d of deliveries(); track d.id) {
                <tr>
                  <td class="font-mono text-xs">#{{ d.id }}</td>
                  <td class="text-xs font-medium">{{ d.endpointName }}</td>
                  <td class="font-mono text-xs">{{ d.event }}</td>
                  <td>
                    <span class="badge" [class]="d.delivered ? 'badge-ok' : 'badge-down'">
                      {{ d.statusCode || 'ERR' }}
                    </span>
                  </td>
                  <td class="text-xs text-slate-500">{{ d.createdAt | date: 'short' }}</td>
                  <td class="text-right">
                    <button type="button" (click)="retry(d.id)" class="btn-secondary !px-2 !py-1 !text-[11px]">Retry</button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="py-6 text-center text-xs text-slate-500">No deliveries logged yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class AdminWebhooksComponent implements OnInit {
  private readonly api = inject(EngagementApi);
  readonly availableEvents = signal<string[]>([]);
  readonly endpoints = signal<any[]>([]);
  readonly deliveries = signal<any[]>([]);
  readonly revealedSecret = signal('');
  readonly saving = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  selectedEvents = new Set<string>(['*']);
  draft = { name: '', url: '' };

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      const [epRes, delRes] = await Promise.all([this.api.listWebhooks(), this.api.listDeliveries()]);
      this.availableEvents.set(epRes.availableEvents ?? []);
      this.endpoints.set(epRes.items ?? []);
      this.deliveries.set(delRes.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load webhooks.'));
    }
  }

  toggleEvent(ev: string): void {
    if (this.selectedEvents.has(ev)) this.selectedEvents.delete(ev);
    else this.selectedEvents.add(ev);
  }

  async create(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.revealedSecret.set('');
    try {
      const res = await this.api.createWebhook({
        name: this.draft.name.trim(),
        url: this.draft.url.trim(),
        events: [...this.selectedEvents],
      });
      this.draft = { name: '', url: '' };
      this.revealedSecret.set(res.signingSecret ?? '');
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.saving.set(false);
    }
  }

  async test(id: number): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.api.testWebhook(id);
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async rotate(id: number): Promise<void> {
    const res = await this.api.rotateWebhookSecret(id);
    this.revealedSecret.set(res.signingSecret ?? '');
    this.notice.set(res.message);
    await this.load();
  }

  async toggle(ep: any): Promise<void> {
    await this.api.updateWebhook(ep.id, { active: !ep.active });
    await this.load();
  }

  async remove(id: number): Promise<void> {
    await this.api.deleteWebhook(id);
    this.notice.set('Webhook deleted.');
    await this.load();
  }

  async retry(id: number): Promise<void> {
    const res = await this.api.retryDelivery(id);
    this.notice.set(res.message);
    await this.load();
  }
}
