import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { AuthStore } from '../../core/services/auth.store';

@Component({
  selector: 'app-reset-password',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="mx-auto max-w-md px-4 py-14">
      <div class="panel">
        <p class="eyebrow">Account Recovery</p>
        <h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Choose a new password</h1>

        @if (message()) {
          <div class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            {{ message() }}
            <a routerLink="/login" class="mt-2 block font-semibold underline">Sign in now →</a>
          </div>
        }
        @if (error()) {
          <p class="mt-4 text-xs text-rose-600">{{ error() }}</p>
        }

        <form (ngSubmit)="submit()" class="mt-5 grid gap-4">
          <label class="field-label">
            Email address
            <input type="email" [(ngModel)]="email" name="email" required />
          </label>
          <label class="field-label">
            Reset token
            <input type="text" [(ngModel)]="token" name="token" required />
          </label>
          <label class="field-label">
            New password (min 8 chars)
            <input type="password" [(ngModel)]="password" name="password" required minlength="8" />
          </label>
          <button type="submit" [disabled]="busy()" class="btn-primary w-full">
            {{ busy() ? 'Updating…' : 'Update password' }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class ResetPasswordComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthStore);

  email = '';
  token = '';
  password = '';
  readonly busy = signal(false);
  readonly message = signal('');
  readonly error = signal('');

  ngOnInit(): void {
    this.email = this.route.snapshot.queryParamMap.get('email') ?? '';
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
  }

  async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    try {
      const res = await this.auth.resetPassword(this.email, this.token, this.password);
      this.message.set(res.message);
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.busy.set(false);
    }
  }
}
