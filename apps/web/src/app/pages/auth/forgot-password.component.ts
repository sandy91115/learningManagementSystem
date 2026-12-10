import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { AuthStore } from '../../core/services/auth.store';

@Component({
  selector: 'app-forgot-password',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="mx-auto max-w-md px-4 py-14">
      <div class="panel">
        <p class="eyebrow">Account Recovery</p>
        <h1 class="mt-1 text-2xl font-bold text-slate-900 dark:text-white">Reset your password</h1>
        <p class="mt-1 text-xs text-slate-500">
          Enter your email address and we will queue a reset token via RabbitMQ.
        </p>

        @if (message()) {
          <div class="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            {{ message() }}
            @if (previewToken()) {
              <div class="mt-2 break-all rounded-lg bg-white/80 p-2 font-mono text-[11px] dark:bg-slate-900">
                Dev token: {{ previewToken() }}
              </div>
              <a
                routerLink="/reset-password"
                [queryParams]="{ email: email, token: previewToken() }"
                class="mt-2 inline-block font-semibold underline"
              >
                Continue to reset form →
              </a>
            }
          </div>
        }
        @if (error()) {
          <p class="mt-4 text-xs text-rose-600">{{ error() }}</p>
        }

        <form (ngSubmit)="submit()" class="mt-5 grid gap-4">
          <label class="field-label">
            Email address
            <input type="email" [(ngModel)]="email" name="email" required placeholder="you@example.com" />
          </label>
          <button type="submit" [disabled]="busy()" class="btn-primary w-full">
            {{ busy() ? 'Sending…' : 'Send reset instructions' }}
          </button>
        </form>
        <a routerLink="/login" class="mt-4 inline-block text-xs font-semibold text-violet-600 hover:underline">
          ← Back to sign in
        </a>
      </div>
    </div>
  `,
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthStore);
  email = '';
  readonly busy = signal(false);
  readonly message = signal('');
  readonly previewToken = signal('');
  readonly error = signal('');

  async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    this.message.set('');
    this.previewToken.set('');
    try {
      const res = await this.auth.forgotPassword(this.email);
      this.message.set(res.message);
      this.previewToken.set(res.previewToken);
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.busy.set(false);
    }
  }
}
