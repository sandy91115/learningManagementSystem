import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import { EngagementApi } from '../../core/services/engagement.api';

@Component({
  selector: 'app-admin-email-templates',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Lifecycle Messaging</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Email Templates &amp; Reminders
          </h1>
          <p class="mt-1 text-xs text-slate-500">
            Automated hourly sweep notifies learners for live sessions (24h), assignment deadlines (24h), and course expiry (3d).
          </p>
        </div>
        <button type="button" (click)="runSweep()" [disabled]="running()" class="btn-primary !text-xs">
          {{ running() ? 'Running sweep…' : 'Run Reminders Now' }}
        </button>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      <div class="space-y-4">
        @for (t of templates(); track t.key) {
          <form (ngSubmit)="save(t)" class="panel space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <h2 class="text-sm font-bold text-slate-900 dark:text-white">{{ t.name }}</h2>
                <code class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] dark:bg-slate-800">{{ t.key }}</code>
                @if (t.customized) { <span class="badge badge-violet">Customized</span> }
              </div>
              <label class="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" [(ngModel)]="t.enabled" [name]="'en_' + t.key" />
                Enabled
              </label>
            </div>
            <label class="field-label">
              Subject
              <input type="text" [(ngModel)]="t.subject" [name]="'sub_' + t.key" required />
            </label>
            <label class="field-label">
              Body
              <textarea [(ngModel)]="t.body" [name]="'body_' + t.key" rows="3" required></textarea>
            </label>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap gap-1 text-[10px]">
                <span class="text-slate-400">Variables:</span>
                @for (v of t.variables; track v) {
                  <code class="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{{ '{{' + v + '}}' }}</code>
                }
              </div>
              <div class="flex gap-2">
                @if (t.customized) {
                  <button type="button" (click)="reset(t.key)" class="btn-secondary !px-3 !py-1.5 !text-xs">Reset default</button>
                }
                <button type="submit" [disabled]="savingKey() === t.key" class="btn-primary !px-3 !py-1.5 !text-xs">
                  {{ savingKey() === t.key ? 'Saving…' : 'Save template' }}
                </button>
              </div>
            </div>
          </form>
        }
      </div>

      <section class="panel space-y-3">
        <h2 class="text-sm font-bold text-slate-900 dark:text-white">Recent Reminder Dispatch Log</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Type</th>
                <th>Recipient</th>
                <th>Subject ID</th>
                <th>Sent At</th>
              </tr>
            </thead>
            <tbody>
              @for (log of logs(); track log.id) {
                <tr>
                  <td class="font-mono text-xs">{{ log.reminderType }}</td>
                  <td class="text-xs">{{ log.userName }} <span class="text-slate-400">({{ log.userEmail }})</span></td>
                  <td class="text-xs">#{{ log.subjectId }}</td>
                  <td class="text-xs text-slate-500">{{ log.sentAt | date: 'medium' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="4" class="py-6 text-center text-xs text-slate-500">No automated reminders sent yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class AdminEmailTemplatesComponent implements OnInit {
  private readonly api = inject(EngagementApi);
  readonly templates = signal<any[]>([]);
  readonly logs = signal<any[]>([]);
  readonly savingKey = signal<string | null>(null);
  readonly running = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    try {
      const [tRes, lRes] = await Promise.all([this.api.listEmailTemplates(), this.api.listReminderLogs(50)]);
      this.templates.set((tRes.items ?? []).map((t) => ({ ...t })));
      this.logs.set(lRes.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load email templates.'));
    }
  }

  async save(t: any): Promise<void> {
    this.savingKey.set(t.key);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.api.updateEmailTemplate(t.key, {
        name: t.name,
        subject: t.subject,
        body: t.body,
        enabled: Boolean(t.enabled),
      });
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.savingKey.set(null);
    }
  }

  async reset(key: string): Promise<void> {
    const res = await this.api.resetEmailTemplate(key);
    this.notice.set(res.message);
    await this.load();
  }

  async runSweep(): Promise<void> {
    this.running.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.api.runRemindersNow();
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to run reminder sweep.'));
    } finally {
      this.running.set(false);
    }
  }
}
