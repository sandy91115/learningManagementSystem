import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import { EngagementApi } from '../../core/services/engagement.api';

@Component({
  selector: 'app-admin-settings',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">System Configuration</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Platform Settings
        </h1>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      <form (ngSubmit)="save()" class="space-y-5">
        <section class="panel grid gap-4 sm:grid-cols-2">
          <h2 class="text-sm font-bold sm:col-span-2">Branding &amp; Appearance</h2>
          <label class="field-label">Platform name<input type="text" [(ngModel)]="form.name" name="name" required /></label>
          <label class="field-label">Support email<input type="email" [(ngModel)]="form.supportEmail" name="supportEmail" required /></label>
          <label class="field-label sm:col-span-2">Tagline<input type="text" [(ngModel)]="form.tagline" name="tagline" /></label>
          <label class="field-label">Timezone<input type="text" [(ngModel)]="form.timezone" name="timezone" /></label>
          <label class="field-label">
            Default color theme
            <select [(ngModel)]="form.darkModeDefault" name="theme">
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </label>
          <label class="field-label">Courses per page<input type="number" [(ngModel)]="form.coursesPerPage" name="cpp" min="3" max="48" /></label>
          <label class="field-label">Max upload size (MB)<input type="number" [(ngModel)]="form.uploadMaxMb" name="umb" min="1" max="500" /></label>
          <label class="field-label sm:col-span-2">Certificate signatory name<input type="text" [(ngModel)]="form.certificateSignatory" name="sig" placeholder="e.g. Academic Director, Lokshala" /></label>
        </section>

        <section class="panel grid gap-4 sm:grid-cols-2">
          <h2 class="text-sm font-bold sm:col-span-2">Access &amp; Session Policy</h2>
          <label class="field-label">Max concurrent active sessions (0 = unlimited)<input type="number" [(ngModel)]="form.maxActiveSessions" name="sess" min="0" max="50" /></label>
          <div class="flex flex-col justify-end gap-2 text-xs">
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.registrationOpen" name="reg" /> Allow open learner registration</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.requireEmailVerification" name="ver" /> Require verified email before checkout</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.emailNotifications" name="mail" /> Dispatch transactional &amp; reminder emails</label>
          </div>
        </section>

        <section class="panel grid gap-4 sm:grid-cols-3">
          <h2 class="text-sm font-bold sm:col-span-3">GST Billing &amp; Commission Profile</h2>
          <label class="field-label">Business legal name<input type="text" [(ngModel)]="form.businessName" name="bName" /></label>
          <label class="field-label">GSTIN<input type="text" [(ngModel)]="form.gstNumber" name="gst" /></label>
          <label class="field-label">GST rate (%)<input type="number" [(ngModel)]="form.gstRatePercent" name="gstRate" min="0" max="50" /></label>
          <label class="field-label sm:col-span-3">Business address<input type="text" [(ngModel)]="form.businessAddress" name="bAddr" /></label>
          <label class="field-label">Instructor commission (%)<input type="number" [(ngModel)]="form.instructorCommissionPercent" name="comm" min="0" max="100" /></label>
          <label class="field-label">Min payout (paise)<input type="number" [(ngModel)]="form.minPayoutAmount" name="minP" min="100" /></label>
          <div class="flex flex-col justify-end gap-2 text-xs">
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.gstEnabled" name="gstOn" /> Enable GST</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.manualPayments" name="manOn" /> Allow manual payments</label>
          </div>
          <label class="field-label sm:col-span-3">
            Manual payment instructions
            <textarea [(ngModel)]="form.paymentInstructions" name="pInst" rows="2" placeholder="Bank transfer / UPI reference notes shown to learners…"></textarea>
          </label>
        </section>

        <button type="submit" [disabled]="saving()" class="btn-primary">
          {{ saving() ? 'Saving…' : 'Save Platform Settings' }}
        </button>
      </form>
    </div>
  `,
})
export class AdminSettingsComponent implements OnInit {
  private readonly api = inject(EngagementApi);
  readonly saving = signal(false);
  readonly notice = signal('');
  readonly error = signal('');
  form: any = {};

  async ngOnInit(): Promise<void> {
    try {
      this.form = { ...(await this.api.getSettings()).settings };
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load settings.'));
    }
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.api.updateSettings(this.form);
      this.form = { ...res.settings };
      this.notice.set(res.message);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to save settings.'));
    } finally {
      this.saving.set(false);
    }
  }
}
