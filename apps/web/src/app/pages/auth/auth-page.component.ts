import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { OAuthProviderStatus } from '../../core/models/auth.models';
import { AuthStore } from '../../core/services/auth.store';

@Component({
  selector: 'app-auth-page',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="mx-auto flex max-w-md flex-col px-4 py-14 sm:px-6">
      <div class="panel">
        <div class="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
          <button
            type="button"
            (click)="mode.set('login'); error.set('')"
            class="flex-1 rounded-lg py-2 transition"
            [class]="mode() === 'login' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : 'text-slate-500'"
          >
            Sign in
          </button>
          <button
            type="button"
            (click)="mode.set('register'); error.set('')"
            class="flex-1 rounded-lg py-2 transition"
            [class]="mode() === 'register' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : 'text-slate-500'"
          >
            Create account
          </button>
        </div>

        <h1 class="mt-6 text-2xl font-bold tracking-[-0.025em] text-slate-900 dark:text-white">
          {{ mode() === 'login' ? 'Welcome back' : 'Start learning with Lokshala' }}
        </h1>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {{ mode() === 'login' ? 'Sign in with your account or continue with Google / Meta.' : 'Create your free learner account in seconds.' }}
        </p>

        @if (error()) {
          <div class="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            {{ error() }}
          </div>
        }

        <div class="mt-5 grid grid-cols-2 gap-2.5">
          @for (p of providers(); track p.provider) {
            @if (p.enabled) {
              <a [href]="auth.oauthStartUrl(p.provider, returnTo())" class="btn-secondary !text-xs">
                <span>{{ p.provider === 'google' ? 'G' : 'f' }}</span>
                <span>{{ p.displayName }}</span>
              </a>
            } @else {
              <button
                type="button"
                disabled
                title="Configure OAuth credentials in .env to enable"
                class="btn-secondary !text-xs"
              >
                <span>{{ p.displayName }} (Off)</span>
              </button>
            }
          }
        </div>

        <div class="my-5 flex items-center gap-3 text-[11px] font-medium text-slate-400">
          <span class="h-px flex-1 bg-slate-200 dark:bg-slate-800"></span>
          <span>OR WITH EMAIL</span>
          <span class="h-px flex-1 bg-slate-200 dark:bg-slate-800"></span>
        </div>

        <form (ngSubmit)="submit()" class="grid gap-4">
          @if (mode() === 'register') {
            <label class="field-label">
              Full name
              <input type="text" [(ngModel)]="name" name="name" required minlength="2" placeholder="Ananya Verma" />
            </label>
          }

          <label class="field-label">
            Email address
            <input type="email" [(ngModel)]="email" name="email" required placeholder="you@example.com" />
          </label>

          <label class="field-label">
            <span class="flex items-center justify-between">
              <span>Password</span>
              @if (mode() === 'login') {
                <a routerLink="/forgot-password" class="font-medium text-violet-600 hover:underline dark:text-violet-400">
                  Forgot password?
                </a>
              }
            </span>
            <input type="password" [(ngModel)]="password" name="password" required [minlength]="mode() === 'register' ? 8 : 1" placeholder="••••••••" />
          </label>

          <button type="submit" [disabled]="submitting()" class="btn-primary w-full">
            {{ submitting() ? 'Please wait…' : mode() === 'login' ? 'Sign in' : 'Create account' }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class AuthPageComponent implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly mode = signal<'login' | 'register'>('login');
  readonly providers = signal<OAuthProviderStatus[]>([
    { provider: 'google', displayName: 'Google', enabled: false },
    { provider: 'meta', displayName: 'Meta', enabled: false },
  ]);
  readonly returnTo = signal('');
  readonly submitting = signal(false);
  readonly error = signal('');

  name = '';
  email = '';
  password = '';

  async ngOnInit(): Promise<void> {
    if (this.route.snapshot.data['mode'] === 'register') {
      this.mode.set('register');
    }
    const qp = this.route.snapshot.queryParamMap;
    this.returnTo.set(qp.get('returnTo') ?? '');
    if (qp.get('error')) {
      this.error.set(qp.get('error')!);
    }
    this.providers.set(await this.auth.getOAuthProviders());
  }

  async submit(): Promise<void> {
    this.submitting.set(true);
    this.error.set('');
    try {
      const user =
        this.mode() === 'login'
          ? await this.auth.login(this.email, this.password)
          : await this.auth.register(this.name, this.email, this.password);

      const safeReturn = this.returnTo().startsWith('/') ? this.returnTo() : '';
      const target = safeReturn || (user.canAccessStudio ? '/admin' : '/my-learning');
      await this.router.navigateByUrl(target);
    } catch (err) {
      this.error.set(extractApiError(err, 'Authentication failed.'));
    } finally {
      this.submitting.set(false);
    }
  }
}
