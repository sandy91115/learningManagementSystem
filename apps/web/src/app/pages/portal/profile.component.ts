import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { SessionDto } from '../../core/models/auth.models';
import { AccountApi } from '../../core/services/account.api';
import { AuthStore } from '../../core/services/auth.store';

@Component({
  selector: 'app-profile',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <p class="eyebrow">Account & Security</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.025em] text-slate-900 dark:text-white">
          Profile & Active Devices
        </h1>
      </div>

      @if (feedback()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {{ feedback() }}
        </div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {{ error() }}
        </div>
      }

      <div class="panel">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-bold text-slate-900 dark:text-white">Personal Information</h2>
          <div class="flex gap-2">
            <span class="badge" [class]="auth.user()?.googleLinked ? 'badge-ok' : 'badge-muted'">
              Google: {{ auth.user()?.googleLinked ? 'Linked' : 'Not linked' }}
            </span>
            <span class="badge" [class]="auth.user()?.metaLinked ? 'badge-ok' : 'badge-muted'">
              Meta: {{ auth.user()?.metaLinked ? 'Linked' : 'Not linked' }}
            </span>
          </div>
        </div>

        <form (ngSubmit)="saveProfile()" class="mt-5 grid gap-4 sm:grid-cols-2">
          <label class="field-label">
            Full name
            <input type="text" [(ngModel)]="name" name="name" required minlength="2" />
          </label>
          <label class="field-label">
            Email (read-only)
            <input type="email" [value]="auth.user()?.email || ''" disabled />
          </label>
          <label class="field-label sm:col-span-2">
            Avatar URL
            <input type="url" [(ngModel)]="avatarUrl" name="avatarUrl" placeholder="https://…" />
          </label>
          <label class="field-label sm:col-span-2">
            Instructor payout details (optional)
            <textarea [(ngModel)]="payoutDetails" name="payoutDetails" rows="2" placeholder="UPI ID or bank account notes"></textarea>
          </label>
          <div class="sm:col-span-2">
            <button type="submit" [disabled]="saving()" class="btn-primary">
              {{ saving() ? 'Saving…' : 'Save profile' }}
            </button>
          </div>
        </form>
      </div>

      @if (!auth.user()?.emailVerifiedAt) {
        <div class="panel">
          <h2 class="text-base font-bold text-slate-900 dark:text-white">Verify Email Token</h2>
          <form (ngSubmit)="confirmEmail()" class="mt-4 flex flex-wrap gap-3">
            <input
              type="text"
              [(ngModel)]="verificationToken"
              name="verificationToken"
              placeholder="Paste verification token"
              class="min-w-60 flex-1"
            />
            <button type="submit" class="btn-primary">Verify email</button>
          </form>
        </div>
      }

      <div class="panel">
        <h2 class="text-base font-bold text-slate-900 dark:text-white">Change Password</h2>
        <form (ngSubmit)="savePassword()" class="mt-4 grid gap-4 sm:grid-cols-2">
          <label class="field-label">
            Current password
            <input type="password" [(ngModel)]="currentPassword" name="currentPassword" required />
          </label>
          <label class="field-label">
            New password (min 8 chars)
            <input type="password" [(ngModel)]="newPassword" name="newPassword" required minlength="8" />
          </label>
          <div class="sm:col-span-2">
            <button type="submit" class="btn-secondary">Update password</button>
          </div>
        </form>
      </div>

      <div class="panel">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900 dark:text-white">Device Sessions</h2>
            <p class="text-xs text-slate-500">Tracked in PostgreSQL (<code>lms_auth</code>) and cached in Redis.</p>
          </div>
          <button type="button" (click)="revokeOthers()" class="btn-danger">
            Revoke all other sessions
          </button>
        </div>

        <div class="table-wrap mt-4">
          <table class="data-table">
            <thead>
              <tr>
                <th>Device</th>
                <th>IP Address</th>
                <th>Last Active</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              @for (s of sessions(); track s.id) {
                <tr>
                  <td class="font-medium text-slate-900 dark:text-white">
                    {{ s.deviceLabel }}
                    @if (s.sessionId === auth.sessionId()) {
                      <span class="badge badge-violet ml-1.5">This device</span>
                    }
                  </td>
                  <td class="font-mono text-xs text-slate-500">{{ s.ipAddress || '—' }}</td>
                  <td class="text-xs text-slate-500">{{ s.lastActiveAt | date: 'medium' }}</td>
                  <td>
                    <span class="badge" [class]="s.revokedAt ? 'badge-muted' : 'badge-ok'">
                      {{ s.revokedAt ? 'Revoked' : 'Active' }}
                    </span>
                  </td>
                  <td class="text-right">
                    @if (!s.revokedAt) {
                      <button type="button" (click)="revokeOne(s.id)" class="btn-danger">Revoke</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="5" class="text-center text-xs text-slate-500">No recorded sessions.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
})
export class ProfileComponent implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly api = inject(AccountApi);

  name = '';
  avatarUrl = '';
  payoutDetails = '';
  currentPassword = '';
  newPassword = '';
  verificationToken = '';

  readonly sessions = signal<SessionDto[]>([]);
  readonly saving = signal(false);
  readonly feedback = signal('');
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    const user = (await this.auth.reloadProfile()) ?? this.auth.user();
    if (user) {
      this.name = user.name;
      this.avatarUrl = user.avatarUrl;
      this.payoutDetails = user.payoutDetails;
    }
    await this.loadSessions();
  }

  async loadSessions(): Promise<void> {
    try {
      const res = await this.api.listSessions();
      this.sessions.set(res.sessions);
    } catch {
      this.sessions.set([]);
    }
  }

  async saveProfile(): Promise<void> {
    this.saving.set(true);
    this.feedback.set('');
    this.error.set('');
    try {
      const res = await this.api.updateProfile({
        name: this.name,
        avatarUrl: this.avatarUrl,
        payoutDetails: this.payoutDetails,
      });
      this.auth.setUser(res.user);
      this.feedback.set('Profile saved.');
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.saving.set(false);
    }
  }

  async savePassword(): Promise<void> {
    this.feedback.set('');
    this.error.set('');
    try {
      const res = await this.api.updatePassword({
        currentPassword: this.currentPassword,
        newPassword: this.newPassword,
      });
      this.currentPassword = '';
      this.newPassword = '';
      this.feedback.set(res.message);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async confirmEmail(): Promise<void> {
    this.feedback.set('');
    this.error.set('');
    try {
      const res = await this.auth.verifyEmail(this.verificationToken);
      this.verificationToken = '';
      await this.auth.reloadProfile();
      this.feedback.set(res.message);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async revokeOne(id: number): Promise<void> {
    try {
      await this.api.revokeSession(id);
      await this.loadSessions();
      this.feedback.set('Session revoked.');
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async revokeOthers(): Promise<void> {
    try {
      const res = await this.api.revokeOtherSessions();
      await this.loadSessions();
      this.feedback.set(`Revoked ${res.revokedCount} other active session(s).`);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
