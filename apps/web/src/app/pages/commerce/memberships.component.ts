import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { AuthStore } from '../../core/services/auth.store';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-memberships-page',
  imports: [DatePipe],
  template: `
    <section class="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div class="max-w-2xl">
        <p class="eyebrow">All-Access &amp; Curated Plans</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Membership Plans
        </h1>
        <p class="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
          Unlock courses across the catalog with recurring memberships and optional free trial windows.
        </p>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {{ notice() }}
        </div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      <div class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        @for (p of plans(); track p.id) {
          <article class="panel flex flex-col justify-between space-y-5" [class.ring-2]="p.featured" [class.ring-violet-600]="p.featured">
            <div class="space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-lg font-bold text-slate-900 dark:text-white">{{ p.name }}</h2>
                @if (p.featured) { <span class="badge badge-violet">Popular</span> }
              </div>
              <p class="text-3xl font-bold text-slate-950 dark:text-white">
                {{ commerce.formatInr(p.price) }}
                <span class="text-xs font-normal text-slate-500">/ {{ p.interval }}</span>
              </p>
              @if (p.trialDays > 0) {
                <span class="badge badge-ok">{{ p.trialDays }}-day free trial</span>
              }
              <p class="text-xs leading-5 text-slate-600 dark:text-slate-300">{{ p.description || 'Structured membership access to Lokshala LMS courses.' }}</p>
              <ul class="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                <li>✓ Scope: <strong class="capitalize">{{ p.scope === 'all' ? 'All published courses' : p.scope === 'category' ? 'Category collection' : p.courseCount + ' selected courses' }}</strong></li>
                @if (p.certificateEnabled) { <li>✓ Completion certificates included</li> }
              </ul>
            </div>

            <div>
              @if (p.subscription; as sub) {
                @if (sub.accessible) {
                  <span class="badge badge-ok">Active ({{ sub.status }})</span>
                } @else if (sub.status === 'pending' && sub.providerShortUrl) {
                  <a [href]="sub.providerShortUrl" target="_blank" rel="noopener" class="btn-primary w-full text-center">
                    Authorize on Razorpay ↗
                  </a>
                } @else if (sub.status === 'pending') {
                  <span class="badge badge-warn">Pending approval</span>
                } @else {
                  <button type="button" (click)="subscribe(p.id)" [disabled]="busyPlanId() === p.id" class="btn-primary w-full">
                    Re-subscribe
                  </button>
                }
              } @else {
                <button type="button" (click)="subscribe(p.id)" [disabled]="busyPlanId() === p.id" class="btn-primary w-full">
                  {{ busyPlanId() === p.id ? 'Starting…' : p.trialDays > 0 ? 'Start Free Trial' : p.price === 0 ? 'Activate Free Plan' : 'Subscribe' }}
                </button>
              }
            </div>
          </article>
        } @empty {
          <div class="panel col-span-full py-12 text-center text-xs text-slate-500">
            No active membership plans published yet.
          </div>
        }
      </div>

      @if (auth.isAuthenticated() && mySubs().length > 0) {
        <div class="panel space-y-3">
          <h2 class="text-base font-bold text-slate-900 dark:text-white">My Subscriptions</h2>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Gateway</th>
                  <th>Status</th>
                  <th>Current period end</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (s of mySubs(); track s.id) {
                  <tr>
                    <td class="font-semibold">{{ s.planName }} <span class="text-xs text-slate-500">({{ s.planInterval }})</span></td>
                    <td class="uppercase text-xs text-slate-500">{{ s.gateway }}</td>
                    <td>
                      <span class="badge" [class]="s.accessible ? 'badge-ok' : s.status === 'pending' ? 'badge-warn' : 'badge-down'">
                        {{ s.status }}
                      </span>
                    </td>
                    <td class="text-xs text-slate-500">{{ s.currentPeriodEnd ? (s.currentPeriodEnd | date: 'mediumDate') : '—' }}</td>
                    <td class="text-right">
                      @if (s.status === 'active' || s.status === 'trialing' || s.status === 'pending') {
                        <button type="button" (click)="cancel(s.id)" class="btn-danger">Cancel</button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </section>
  `,
})
export class MembershipsComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly commerce = inject(CommerceApi);
  private readonly router = inject(Router);

  readonly plans = signal<any[]>([]);
  readonly mySubs = signal<any[]>([]);
  readonly busyPlanId = signal<number | null>(null);
  readonly notice = signal('');
  readonly error = signal('');

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const [plansRes, subsRes] = await Promise.all([
        this.commerce.listPublicPlans(),
        this.auth.isAuthenticated() ? this.commerce.getMySubscriptions() : Promise.resolve({ items: [] }),
      ]);
      this.plans.set(plansRes.items ?? []);
      this.mySubs.set(subsRes.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load membership plans.'));
    }
  }

  async subscribe(planId: number): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/login'], { queryParams: { next: '/memberships' } });
      return;
    }
    this.busyPlanId.set(planId);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.subscribePlan(planId);
      this.notice.set(res.message || 'Subscription updated.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to subscribe.'));
    } finally {
      this.busyPlanId.set(null);
    }
  }

  async cancel(subId: number): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.cancelSubscription(subId);
      this.notice.set(res.message || 'Subscription cancelled.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to cancel subscription.'));
    }
  }
}
