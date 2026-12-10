import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto, TaxonomyItemDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-catalog',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Public Catalog · course-service</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Explore Courses
          </h1>
          <p class="mt-1 text-sm text-slate-500">
            Redis-cached storefront with instant search, taxonomy filtering, sale windows, and free lesson previews.
          </p>
        </div>
        <span class="badge badge-violet">{{ total() }} published course(s)</span>
      </div>

      <form (ngSubmit)="load(1)" class="panel grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <input
          type="search"
          [(ngModel)]="search"
          name="search"
          placeholder="Search courses…"
          class="lg:col-span-2"
        />
        <select [(ngModel)]="category" name="category" (change)="load(1)">
          <option value="">All categories</option>
          @for (c of categories(); track c.id) {
            <option [value]="c.slug">{{ c.name }} ({{ c.courseCount }})</option>
          }
        </select>
        <select [(ngModel)]="level" name="level" (change)="load(1)">
          <option value="all">All levels</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
        <select [(ngModel)]="price" name="price" (change)="load(1)">
          <option value="all">All prices</option>
          <option value="free">Free</option>
          <option value="paid">Paid</option>
        </select>
        <select [(ngModel)]="sort" name="sort" (change)="load(1)">
          <option value="newest">Featured & Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="title">Title A–Z</option>
        </select>
      </form>

      @if (tags().length > 0) {
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            (click)="tag = ''; load(1)"
            class="badge"
            [class]="!tag ? 'badge-violet' : 'badge-muted'"
          >
            All tags
          </button>
          @for (t of tags(); track t.id) {
            <button
              type="button"
              (click)="tag = tag === t.slug ? '' : t.slug; load(1)"
              class="badge"
              [class]="tag === t.slug ? 'badge-violet' : 'badge-muted'"
            >
              #{{ t.name }}
            </button>
          }
        </div>
      }

      @if (error()) {
        <div class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          {{ error() }}
        </div>
      } @else if (loading()) {
        <p class="py-12 text-center text-sm text-slate-500">Loading published courses…</p>
      } @else if (courses().length === 0) {
        <div class="panel py-14 text-center">
          <p class="text-base font-semibold text-slate-900 dark:text-white">No published courses match your filters.</p>
          <p class="mt-1 text-xs text-slate-500">
            Create & publish a course from Admin Studio → Courses or AI Studio to see it live here.
          </p>
        </div>
      } @else {
        <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          @for (course of courses(); track course.id) {
            <a
              [routerLink]="['/courses', course.slug]"
              class="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-violet-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
            >
              @if (course.coverUrl) {
                <img
                  [src]="api.mediaUrl(course.coverUrl)"
                  [alt]="course.title"
                  class="h-44 w-full object-cover"
                />
              } @else {
                <div class="flex h-44 items-end bg-gradient-to-br from-violet-600 to-slate-900 p-5 text-white">
                  <span class="text-xs font-semibold uppercase tracking-[0.14em] text-violet-200">
                    {{ course.categories[0]?.name || course.language }}
                  </span>
                </div>
              }

              <div class="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div class="flex items-center gap-2">
                    <span class="badge badge-violet capitalize">{{ course.level }}</span>
                    @if (course.featured) {
                      <span class="badge badge-ok">Featured</span>
                    }
                    @if (course.onSale) {
                      <span class="badge badge-warn">Sale</span>
                    }
                  </div>
                  <h2 class="mt-3 text-base font-bold tracking-[-0.015em] text-slate-900 group-hover:text-violet-600 dark:text-white">
                    {{ course.title }}
                  </h2>
                  <p class="mt-1.5 line-clamp-2 text-xs leading-5 text-slate-600 dark:text-slate-300">
                    {{ course.summary }}
                  </p>
                </div>

                <div class="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs dark:border-slate-800">
                  <span class="text-slate-500">
                    {{ course.lessonCount }} lessons · {{ course.totalDurationMinutes }}m
                  </span>
                  <span class="font-bold text-slate-900 dark:text-white">
                    @if (course.onSale) {
                      <span class="mr-1.5 font-normal text-slate-400 line-through">{{ api.formatPrice(course.price) }}</span>
                    }
                    {{ api.formatPrice(course.effectivePrice) }}
                  </span>
                </div>
              </div>
            </a>
          }
        </div>
      }
    </div>
  `,
})
export class CatalogComponent implements OnInit {
  readonly api = inject(CourseApi);

  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly categories = signal<TaxonomyItemDto[]>([]);
  readonly tags = signal<TaxonomyItemDto[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal('');

  search = '';
  category = '';
  tag = '';
  level = 'all';
  price = 'all';
  sort = 'newest';

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadTaxonomy(), this.load(1)]);
  }

  async loadTaxonomy(): Promise<void> {
    try {
      const [cats, tags] = await Promise.all([
        this.api.listPublicTaxonomy('categories'),
        this.api.listPublicTaxonomy('tags'),
      ]);
      this.categories.set(cats.items);
      this.tags.set(tags.items);
    } catch {
      // Non-fatal if course-service is offline.
    }
  }

  async load(page: number): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.api.listPublicCourses({
        page,
        limit: 12,
        search: this.search,
        category: this.category,
        tag: this.tag,
        level: this.level,
        price: this.price,
        sort: this.sort,
      });
      this.courses.set(res.items);
      this.total.set(res.total);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load courses. Make sure course-service is running (`pnpm dev:phase2`).'));
    } finally {
      this.loading.set(false);
    }
  }
}
