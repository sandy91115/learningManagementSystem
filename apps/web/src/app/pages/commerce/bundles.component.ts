import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-bundles-page',
  imports: [FormsModule, RouterLink],
  template: `
    <section class="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Curated Learning Tracks</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Course Bundles
          </h1>
          <p class="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Save across bundled courses with optional evergreen additions and specialization certificates.
          </p>
        </div>
        <form (ngSubmit)="load()" class="flex gap-2">
          <input type="text" [(ngModel)]="search" name="q" placeholder="Search bundles…" class="!w-56 !py-2 !text-xs" />
          <button type="submit" class="btn-secondary !py-2 !text-xs">Search</button>
        </form>
      </div>

      @if (error()) {
        <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</p>
      }

      @if (loading()) {
        <p class="text-sm text-slate-500">Loading bundles…</p>
      } @else {
        <div class="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          @for (b of items(); track b.id) {
            <article class="panel flex flex-col justify-between space-y-4">
              <div class="space-y-2.5">
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="badge badge-violet">{{ b.courseCount }} courses</span>
                  @if (b.evergreen) { <span class="badge badge-ok">Evergreen</span> }
                  @if (b.certificateEnabled) { <span class="badge badge-muted">Certificate</span> }
                  @if (b.enrolled) { <span class="badge badge-ok">Owned</span> }
                </div>
                <h2 class="text-lg font-bold tracking-[-0.02em] text-slate-900 dark:text-white">
                  {{ b.title }}
                </h2>
                <p class="text-xs leading-5 text-slate-600 dark:text-slate-300">{{ b.summary }}</p>
                @if (b.enrollment; as e) {
                  <div class="space-y-1 pt-1">
                    <div class="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div class="h-full rounded-full bg-violet-600" [style.width.%]="e.progressPercent"></div>
                    </div>
                    <p class="text-[11px] text-slate-500">{{ e.completedCourses }}/{{ b.courseCount }} completed ({{ e.progressPercent }}%)</p>
                  </div>
                }
              </div>

              <div class="flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                <div>
                  <span class="text-lg font-bold text-slate-900 dark:text-white">{{ commerce.formatInr(b.price) }}</span>
                  @if (b.savings > 0) {
                    <span class="ml-2 text-xs text-emerald-600">Save {{ commerce.formatInr(b.savings) }}</span>
                  }
                </div>
                <a [routerLink]="['/bundles', b.slug]" class="btn-primary !px-3.5 !py-2 !text-xs">
                  {{ b.enrolled ? 'Open track' : 'View bundle' }}
                </a>
              </div>
            </article>
          } @empty {
            <div class="panel col-span-full py-12 text-center text-xs text-slate-500">
              No published course bundles available yet.
            </div>
          }
        </div>
      }
    </section>
  `,
})
export class BundlesComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  readonly items = signal<any[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  search = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.commerce.listPublicBundles(this.search);
      this.items.set(res.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load course bundles.'));
    } finally {
      this.loading.set(false);
    }
  }
}
