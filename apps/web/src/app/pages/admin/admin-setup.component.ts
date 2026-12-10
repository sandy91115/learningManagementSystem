import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import { EngagementApi } from '../../core/services/engagement.api';

@Component({
  selector: 'app-admin-setup',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Credentials &amp; Connectors</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Setup &amp; Live Keys
        </h1>
        <p class="mt-1 text-xs text-slate-500">
          Secrets saved here are encrypted at rest with AES-256-GCM inside <code>lms_engagement.lms_settings</code> and never sent back to the browser.
        </p>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      <form (ngSubmit)="save()" class="space-y-5">
        <!-- SMTP Mail -->
        <section class="panel grid gap-3 sm:grid-cols-3">
          <div class="flex items-center justify-between sm:col-span-3">
            <h2 class="text-sm font-bold">SMTP Mailer</h2>
            <label class="flex items-center gap-2 text-xs"><input type="checkbox" [(ngModel)]="toggles.emailNotifications" name="enMail" /> Enabled</label>
          </div>
          <label class="field-label">Driver<select [(ngModel)]="cfg.mail_mailer" name="mDriver"><option value="log">Log (dev fallback)</option><option value="smtp">SMTP</option></select></label>
          <label class="field-label">Host<input type="text" [(ngModel)]="cfg.mail_host" name="mHost" placeholder="smtp.gmail.com" /></label>
          <label class="field-label">Port<input type="number" [(ngModel)]="cfg.mail_port" name="mPort" /></label>
          <label class="field-label">Encryption<select [(ngModel)]="cfg.mail_scheme" name="mScheme"><option value="tls">STARTTLS (587)</option><option value="ssl">SSL/TLS (465)</option><option value="none">None</option></select></label>
          <label class="field-label">Username<input type="text" [(ngModel)]="cfg.mail_username" name="mUser" /></label>
          <label class="field-label">
            Password <span class="badge badge-muted ml-1">{{ secretLabel('mail_password') }}</span>
            <input type="password" [(ngModel)]="secrets['mail_password']" name="mPass" placeholder="Leave blank to keep existing" autocomplete="new-password" />
          </label>
          <label class="field-label">From email<input type="email" [(ngModel)]="cfg.mail_from_address" name="mFrom" /></label>
          <label class="field-label">From name<input type="text" [(ngModel)]="cfg.mail_from_name" name="mFromName" /></label>
          <div class="flex items-end gap-2">
            <input type="email" [(ngModel)]="testEmailTo" name="testTo" placeholder="test@example.com" class="flex-1 !py-2 !text-xs" />
            <button type="button" (click)="sendTest()" [disabled]="sendingTest()" class="btn-secondary !py-2 !text-xs">
              {{ sendingTest() ? 'Sending…' : 'Test Mail' }}
            </button>
          </div>
        </section>

        <!-- Razorpay -->
        <section class="panel grid gap-3 sm:grid-cols-3">
          <div class="flex items-center justify-between sm:col-span-3">
            <div>
              <h2 class="text-sm font-bold">Razorpay Payments</h2>
              <p class="text-[11px] text-slate-500">Webhook URL: <code>{{ endpoints().razorpayWebhookUrl }}</code></p>
            </div>
            <label class="flex items-center gap-2 text-xs"><input type="checkbox" [(ngModel)]="toggles.razorpayEnabled" name="enRzp" /> Enabled</label>
          </div>
          <label class="field-label">Key ID<input type="text" [(ngModel)]="cfg.razorpay_key" name="rzpKey" placeholder="rzp_test_…" /></label>
          <label class="field-label">
            Key Secret <span class="badge badge-muted ml-1">{{ secretLabel('razorpay_secret') }}</span>
            <input type="password" [(ngModel)]="secrets['razorpay_secret']" name="rzpSec" placeholder="Leave blank to keep" autocomplete="new-password" />
          </label>
          <label class="field-label">
            Webhook Secret <span class="badge badge-muted ml-1">{{ secretLabel('razorpay_webhook_secret') }}</span>
            <input type="password" [(ngModel)]="secrets['razorpay_webhook_secret']" name="rzpWh" placeholder="Leave blank to keep" autocomplete="new-password" />
          </label>
        </section>

        <!-- Google & Meta OAuth -->
        <section class="panel grid gap-3 sm:grid-cols-2">
          <h2 class="text-sm font-bold sm:col-span-2">OAuth 2.0 (Google &amp; Meta)</h2>
          <div class="space-y-2.5 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <div class="flex items-center justify-between">
              <strong class="text-xs">Google OAuth</strong>
              <label class="flex items-center gap-1.5 text-xs"><input type="checkbox" [(ngModel)]="toggles.googleLoginEnabled" name="enG" /> Enabled</label>
            </div>
            <p class="text-[10px] break-all text-slate-500">Callback: <code>{{ endpoints().googleCallbackUrl }}</code></p>
            <label class="field-label">Client ID<input type="text" [(ngModel)]="cfg.google_client_id" name="gId" /></label>
            <label class="field-label">Client Secret <span class="badge badge-muted ml-1">{{ secretLabel('google_client_secret') }}</span>
              <input type="password" [(ngModel)]="secrets['google_client_secret']" name="gSec" placeholder="Leave blank to keep" autocomplete="new-password" />
            </label>
          </div>
          <div class="space-y-2.5 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
            <div class="flex items-center justify-between">
              <strong class="text-xs">Meta (Facebook) OAuth</strong>
              <label class="flex items-center gap-1.5 text-xs"><input type="checkbox" [(ngModel)]="toggles.metaLoginEnabled" name="enM" /> Enabled</label>
            </div>
            <p class="text-[10px] break-all text-slate-500">Callback: <code>{{ endpoints().metaCallbackUrl }}</code></p>
            <label class="field-label">App ID<input type="text" [(ngModel)]="cfg.meta_app_id" name="mId" /></label>
            <label class="field-label">App Secret <span class="badge badge-muted ml-1">{{ secretLabel('meta_app_secret') }}</span>
              <input type="password" [(ngModel)]="secrets['meta_app_secret']" name="mSec" placeholder="Leave blank to keep" autocomplete="new-password" />
            </label>
          </div>
        </section>

        <!-- AI Studio & Live Video -->
        <section class="panel grid gap-3 sm:grid-cols-3">
          <h2 class="text-sm font-bold sm:col-span-3">AI Studio &amp; Live Meetings</h2>
          <label class="field-label">
            Default AI provider
            <select [(ngModel)]="toggles.aiProvider" name="aiProv">
              <option value="heuristic">Heuristic (offline)</option>
              <option value="gemini">Google Gemini</option>
              <option value="openai">OpenAI</option>
            </select>
          </label>
          <label class="field-label">Gemini Model<input type="text" [(ngModel)]="cfg.gemini_model" name="gMod" /></label>
          <label class="field-label">Gemini Key <span class="badge badge-muted ml-1">{{ secretLabel('gemini_key') }}</span>
            <input type="password" [(ngModel)]="secrets['gemini_key']" name="gemKey" placeholder="Leave blank to keep" autocomplete="new-password" />
          </label>
          <label class="field-label">OpenAI Model<input type="text" [(ngModel)]="cfg.openai_model" name="oMod" /></label>
          <label class="field-label">OpenAI Key <span class="badge badge-muted ml-1">{{ secretLabel('openai_key') }}</span>
            <input type="password" [(ngModel)]="secrets['openai_key']" name="oaiKey" placeholder="Leave blank to keep" autocomplete="new-password" />
          </label>
          <label class="field-label">Zoom Client ID<input type="text" [(ngModel)]="cfg.zoom_client_id" name="zId" /></label>
          <label class="field-label">Zoom Account ID<input type="text" [(ngModel)]="cfg.zoom_account_id" name="zAcc" /></label>
          <label class="field-label">Zoom Secret <span class="badge badge-muted ml-1">{{ secretLabel('zoom_client_secret') }}</span>
            <input type="password" [(ngModel)]="secrets['zoom_client_secret']" name="zSec" placeholder="Leave blank to keep" autocomplete="new-password" />
          </label>
          <label class="field-label">Google Meet Token <span class="badge badge-muted ml-1">{{ secretLabel('google_meet_access_token') }}</span>
            <input type="password" [(ngModel)]="secrets['google_meet_access_token']" name="gmTok" placeholder="Leave blank to keep" autocomplete="new-password" />
          </label>
        </section>

        <button type="submit" [disabled]="saving()" class="btn-primary">
          {{ saving() ? 'Encrypting & saving…' : 'Save Integration Setup' }}
        </button>
      </form>
    </div>
  `,
})
export class AdminSetupComponent implements OnInit {
  private readonly api = inject(EngagementApi);
  readonly secretStatuses = signal<Map<string, { set: boolean; source: string }>>(new Map());
  readonly endpoints = signal<any>({});
  readonly saving = signal(false);
  readonly sendingTest = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  toggles: any = {
    emailNotifications: true,
    razorpayEnabled: false,
    googleLoginEnabled: false,
    metaLoginEnabled: false,
    aiProvider: 'heuristic',
  };
  cfg: {
    mail_mailer: string;
    mail_host: string;
    mail_port: string;
    mail_scheme: string;
    mail_username: string;
    mail_from_address: string;
    mail_from_name: string;
    razorpay_key: string;
    google_client_id: string;
    meta_app_id: string;
    gemini_model: string;
    openai_model: string;
    zoom_client_id: string;
    zoom_account_id: string;
  } = {
    mail_mailer: 'log',
    mail_host: '',
    mail_port: '587',
    mail_scheme: 'tls',
    mail_username: '',
    mail_from_address: '',
    mail_from_name: '',
    razorpay_key: '',
    google_client_id: '',
    meta_app_id: '',
    gemini_model: 'gemini-2.0-flash',
    openai_model: 'gpt-4o-mini',
    zoom_client_id: '',
    zoom_account_id: '',
  };
  secrets: Record<string, string> = {};
  testEmailTo = '';

  ngOnInit(): void {
    void this.load();
  }

  private applyResponse(res: any): void {
    this.toggles = { ...res.toggles };
    this.cfg = { ...res.config };
    this.endpoints.set(res.endpoints ?? {});
    this.secretStatuses.set(
      new Map((res.secrets ?? []).map((s: { key: string; set: boolean; source: string }) => [s.key, s])),
    );
    this.secrets = {};
  }

  secretLabel(key: string): string {
    const st = this.secretStatuses().get(key);
    if (!st?.set) return 'Not set';
    return st.source === 'db' ? 'Set (DB)' : 'Set (ENV)';
  }

  async load(): Promise<void> {
    try {
      this.applyResponse(await this.api.getSetup());
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load setup configuration.'));
    }
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.api.updateSetup({
        toggles: this.toggles,
        config: this.cfg,
        secrets: this.secrets,
      });
      this.applyResponse(res);
      this.notice.set(res.message);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to save setup.'));
    } finally {
      this.saving.set(false);
    }
  }

  async sendTest(): Promise<void> {
    if (!this.testEmailTo.trim()) return;
    this.sendingTest.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.api.sendTestEmail(this.testEmailTo.trim());
      this.notice.set(res.message);
    } catch (err) {
      this.error.set(extractApiError(err, 'Test email failed.'));
    } finally {
      this.sendingTest.set(false);
    }
  }
}
