import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { AuthStore } from '../../core/services/auth.store';

@Component({
  selector: 'app-oauth-callback',
  imports: [RouterLink],
  template: `
    <div class="mx-auto max-w-md px-4 py-20 text-center">
      <div class="panel">
        @if (error()) {
          <h1 class="text-lg font-bold text-slate-900 dark:text-white">Sign-in failed</h1>
          <p class="mt-2 text-xs text-rose-600 dark:text-rose-400">{{ error() }}</p>
          <a routerLink="/login" class="btn-primary mt-5">Back to sign in</a>
        } @else {
          <h1 class="text-lg font-bold text-slate-900 dark:text-white">Completing sign-in…</h1>
          <p class="mt-2 text-xs text-slate-500">
            Exchanging one-time authorization code with the authentication microservice.
          </p>
        }
      </div>
    </div>
  `,
})
export class OAuthCallbackComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);

  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    const code = this.route.snapshot.queryParamMap.get('code') ?? '';
    const returnTo = this.route.snapshot.queryParamMap.get('returnTo') ?? '';
    if (!code) {
      this.error.set('Missing OAuth exchange code.');
      return;
    }

    try {
      const user = await this.auth.exchangeOAuthCode(code);
      const safe = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '';
      await this.router.navigateByUrl(safe || (user.canAccessStudio ? '/admin' : '/my-learning'));
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to finalize social sign-in.'));
    }
  }
}
