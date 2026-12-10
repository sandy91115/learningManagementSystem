import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { AuthStore } from '../../core/services/auth.store';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-bundle-detail',
  imports: [FormsModule, RouterLink],
  template: `
    <section class="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <a routerLink="/bundles" class="text-xs font-semibold text-violet-600 hover:underline">← All bundles</a>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      @if (bundle(); as b) {
        <div class="grid gap-6 lg:grid-cols-3">
          <div class="space-y-5 lg:col-span-2">
            <div class="panel space-y-3">
              <div class="flex flex-wrap gap-1.5">
                <span class="badge badge-violet">{{ b.courseCount }} courses</span>
                @if (b.evergreen) { <span class="badge badge-ok">Evergreen updates included</span> }
                @if (b.accessDays) { <span class="badge badge-muted">{{ b.accessDays }}-day access</span> }
                @else { <span class="badge badge-muted">Lifetime access</span> }
              </div>
              <h1 class="text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">{{ b.title }}</h1>
              <p class="text-sm text-slate-600 dark:text-slate-300">{{ b.summary }}</p>
              @if (b.description) {
                <p class="whitespace-pre-wrap border-t border-slate-100 pt-3 text-xs leading-6 text-slate-600 dark:border-slate-800 dark:text-slate-300">{{ b.description }}</p>
              }
            </div>

            <div class="panel space-y-3">
              <h2 class="text-base font-bold text-slate-900 dark:text-white">Included Courses</h2>
              <div class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                @for (c of b.courses; track c.id; let i = $index) {
                  <div class="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div>
                      <span class="mr-2 font-mono text-slate-400">{{ i + 1 }}.</span>
                      <a [routerLink]="b.enrolled ? ['/learn', c.slug] : ['/courses', c.slug]" class="font-semibold text-slate-900 hover:text-violet-600 dark:text-white">
                        {{ c.title }}
                      </a>
                      <span class="ml-2 capitalize text-slate-500">{{ c.level }} · {{ c.lessonCount }} lessons</span>
                    </div>
                    <div class="flex items-center gap-2">
                      @if (c.completed) {
                        <span class="badge badge-ok">Completed</span>
                      }
                      <span class="text-slate-500">{{ commerce.formatInr(c.effectivePrice) }}</span>
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>

          <aside class="panel h-fit space-y-4">
            <div>
              <p class="text-3xl font-bold text-slate-900 dark:text-white">{{ commerce.formatInr(b.price) }}</p>
              @if (b.savings > 0) {
                <p class="mt-0.5 text-xs text-emerald-600">
                  Value {{ commerce.formatInr(b.retailTotal) }} — Save {{ commerce.formatInr(b.savings) }}
                </p>
              }
            </div>

            @if (b.enrolled) {
              <div class="space-y-3">
                <span class="badge badge-ok">You own this bundle</span>
                <p class="text-xs text-slate-600 dark:text-slate-300">
                  Progress: {{ b.enrollment.completedCourses }} / {{ b.courseCount }} courses ({{ b.enrollment.progressPercent }}%)
                </p>
                @if (b.enrollment.certificateCode) {
                  <a [routerLink]="['/bundle-certificates', b.enrollment.certificateCode]" class="btn-primary w-full text-center">
                    View Bundle Certificate ↗
                  </a>
                } @else {
                  <a routerLink="/my-learning" class="btn-primary w-full text-center">Continue in My Learning</a>
                }
              </div>
            } @else {
              @if (b.price > 0) {
                <label class="field-label">
                  Global coupon code (optional)
                  <input type="text" [(ngModel)]="couponCode" name="coupon" placeholder="ENTERCODE" class="uppercase" />
                </label>
              }
              <button type="button" (click)="buy()" [disabled]="buying()" class="btn-primary w-full">
                {{ buying() ? 'Processing…' : b.price === 0 ? 'Enroll in Free Bundle' : 'Buy Bundle' }}
              </button>
            }
          </aside>
        </div>
      }
    </section>
  `,
})
export class BundleDetailComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  private readonly auth = inject(AuthStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly bundle = signal<any | null>(null);
  readonly buying = signal(false);
  readonly notice = signal('');
  readonly error = signal('');
  couponCode = '';

  async ngOnInit(): Promise<void> {
    const slug = this.route.snapshot.paramMap.get('slug') || '';
    try {
      const res = await this.commerce.getPublicBundle(slug);
      this.bundle.set(res.bundle);
    } catch (err) {
      this.error.set(extractApiError(err, 'Bundle not found.'));
    }
  }

  async buy(): Promise<void> {
    const b = this.bundle();
    if (!b) return;
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/login'], { queryParams: { next: `/bundles/${b.slug}` } });
      return;
    }
    this.buying.set(true);
    this.error.set('');
    try {
      const res = await this.commerce.checkoutBundle(b.id, this.couponCode.trim());
      if (res.order?.id) {
        await this.router.navigate(['/orders', res.order.id]);
      } else {
        this.notice.set(res.message || 'Bundle unlocked!');
        const refreshed = await this.commerce.getPublicBundle(b.slug);
        this.bundle.set(refreshed.bundle);
      }
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to purchase bundle.'));
    } finally {
      this.buying.set(false);
    }
  }
}
