import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseDetailDto, LessonDto } from '../../core/models/course.models';
import { AuthStore } from '../../core/services/auth.store';
import { CommerceApi } from '../../core/services/commerce.api';
import { CourseApi } from '../../core/services/course.api';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-course-detail',
  imports: [RouterLink, FormsModule, DatePipe],
  template: `
    <div class="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <a routerLink="/catalog" class="text-xs font-semibold text-violet-600 hover:underline dark:text-violet-400">
        ← Back to catalog
      </a>

      @if (error()) {
        <div class="panel mt-5 text-sm text-rose-600">{{ error() }}</div>
      } @else if (course(); as c) {
        <div class="mt-5 grid gap-8 lg:grid-cols-12">
          <div class="space-y-6 lg:col-span-8">
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <span class="badge badge-violet capitalize">{{ c.level }}</span>
                <span class="badge badge-muted">{{ c.language }}</span>
                @if (reviewCount() > 0) {
                  <span class="badge badge-warn">★ {{ averageRating() }} ({{ reviewCount() }})</span>
                }
                @for (cat of c.categories; track cat.id) {
                  <span class="badge badge-muted">{{ cat.name }}</span>
                }
              </div>
              <h1 class="mt-3 text-3xl font-bold tracking-[-0.03em] text-slate-900 sm:text-4xl dark:text-white">
                {{ c.title }}
              </h1>
              <p class="mt-3 text-base text-slate-600 dark:text-slate-300">{{ c.summary }}</p>
            </div>

            @if (c.description) {
              <div class="panel">
                <h2 class="text-base font-bold text-slate-900 dark:text-white">About this course</h2>
                <p class="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600 dark:text-slate-300">{{ c.description }}</p>
              </div>
            }

            <div class="grid gap-4 sm:grid-cols-2">
              @if (c.keyFeatures) {
                <div class="panel">
                  <h3 class="text-sm font-bold">Key features</h3>
                  <p class="mt-2 whitespace-pre-line text-xs leading-6 text-slate-600 dark:text-slate-300">{{ c.keyFeatures }}</p>
                </div>
              }
              @if (c.requirements) {
                <div class="panel">
                  <h3 class="text-sm font-bold">Requirements</h3>
                  <p class="mt-2 whitespace-pre-line text-xs leading-6 text-slate-600 dark:text-slate-300">{{ c.requirements }}</p>
                </div>
              }
            </div>

            <div class="panel space-y-4">
              <div class="flex items-center justify-between">
                <h2 class="text-base font-bold">Curriculum</h2>
                <span class="text-xs text-slate-500">
                  {{ c.sections.length }} sections · {{ c.lessonCount }} lessons · {{ c.quizzes.length }} quizzes
                </span>
              </div>
              @for (sec of c.sections; track sec.id) {
                <div class="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                  <div class="bg-slate-50 px-4 py-3 text-xs font-bold dark:bg-slate-950/60">{{ sec.title }}</div>
                  <ul class="divide-y divide-slate-100 dark:divide-slate-800">
                    @for (lesson of sec.lessons; track lesson.id) {
                      <li class="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                        @if (enrolled()) {
                          <a [routerLink]="['/learn', c.slug, 'lessons', lesson.id]" class="font-medium hover:text-violet-600">
                            {{ lesson.title }}
                          </a>
                        } @else {
                          <span class="font-medium">{{ lesson.title }}</span>
                        }
                        <div class="flex items-center gap-2">
                          <span class="text-slate-400">{{ lesson.durationMinutes }}m</span>
                          @if (lesson.isPreview && !enrolled()) {
                            <button type="button" (click)="openPreview(c.slug, lesson.id)" class="badge badge-ok hover:underline">
                              Preview
                            </button>
                          } @else if (!enrolled()) {
                            <span class="badge badge-muted">Locked</span>
                          }
                        </div>
                      </li>
                    }
                  </ul>
                </div>
              }
            </div>

            @if (c.faqs.length > 0) {
              <div class="panel space-y-3">
                <h2 class="text-base font-bold">Frequently Asked Questions</h2>
                @for (faq of c.faqs; track faq.question) {
                  <details class="rounded-xl border border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
                    <summary class="font-semibold">{{ faq.question }}</summary>
                    <p class="mt-2 leading-5 text-slate-600 dark:text-slate-300">{{ faq.answer }}</p>
                  </details>
                }
              </div>
            }

            <div class="panel space-y-4">
              <div class="flex items-center justify-between">
                <h2 class="text-base font-bold">Learner Reviews</h2>
                <span class="text-xs text-slate-500">★ {{ averageRating() }} · {{ reviewCount() }} review(s)</span>
              </div>

              @if (enrolled()) {
                <form (ngSubmit)="submitReview(c.id)" class="grid gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950/60">
                  <div class="flex items-center gap-3 text-xs font-semibold">
                    <span>Your rating:</span>
                    <select [(ngModel)]="myRating" name="myRating" class="!w-28 !py-1 !text-xs">
                      <option [ngValue]="5">5 ★</option>
                      <option [ngValue]="4">4 ★</option>
                      <option [ngValue]="3">3 ★</option>
                      <option [ngValue]="2">2 ★</option>
                      <option [ngValue]="1">1 ★</option>
                    </select>
                  </div>
                  <textarea [(ngModel)]="myReview" name="myReview" rows="2" required placeholder="Share your experience with this course…"></textarea>
                  <button type="submit" class="btn-secondary w-fit !py-1.5 !text-xs">Save review</button>
                </form>
              }

              @for (r of reviews(); track r.id) {
                <div class="border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div class="flex items-center justify-between">
                    <span class="font-semibold">{{ r.userName }} · <span class="text-amber-500">{{ '★'.repeat(r.rating) }}</span></span>
                    <span class="text-slate-400">{{ r.createdAt | date: 'mediumDate' }}</span>
                  </div>
                  <p class="mt-1 text-slate-600 dark:text-slate-300">{{ r.body }}</p>
                </div>
              } @empty {
                <p class="text-xs text-slate-500">No reviews yet.</p>
              }
            </div>
          </div>

          <aside class="lg:col-span-4">
            <div class="panel sticky top-22 space-y-4">
              @if (c.coverUrl) {
                <img [src]="api.mediaUrl(c.coverUrl)" [alt]="c.title" class="h-44 w-full rounded-xl object-cover" />
              }
              <div class="flex items-baseline gap-2">
                <span class="text-3xl font-bold">{{ api.formatPrice(c.effectivePrice) }}</span>
                @if (c.onSale) {
                  <span class="text-sm text-slate-400 line-through">{{ api.formatPrice(c.price) }}</span>
                }
              </div>

              @if (actionMsg()) {
                <p class="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">{{ actionMsg() }}</p>
              }

              @if (enrolled()) {
                <a [routerLink]="['/learn', c.slug]" class="btn-primary w-full">Continue Learning →</a>
              } @else if (c.effectivePrice === 0) {
                <button type="button" (click)="enrollFree(c)" [disabled]="enrolling()" class="btn-primary w-full">
                  {{ enrolling() ? 'Enrolling…' : 'Enroll for Free' }}
                </button>
              } @else {
                <div class="space-y-2">
                  <button type="button" (click)="buyNow(c)" [disabled]="enrolling()" class="btn-primary w-full">
                    {{ enrolling() ? 'Creating order…' : 'Buy Now · ' + api.formatPrice(c.effectivePrice) }}
                  </button>
                  <button type="button" (click)="addToCart(c)" [disabled]="enrolling()" class="btn-secondary w-full !text-xs">
                    Add to Cart
                  </button>
                  @if (auth.isAuthenticated()) {
                    <button type="button" (click)="useMembership(c)" [disabled]="enrolling()" class="btn-secondary w-full !text-xs">
                      Enroll via Membership
                    </button>
                  }
                </div>
              }

              @if (auth.isAuthenticated()) {
                <button type="button" (click)="toggleWish(c.id)" class="btn-secondary w-full !text-xs">
                  {{ wishlisted() ? '♥ Saved to Wishlist' : '♡ Save to Wishlist' }}
                </button>
              }

              <ul class="space-y-2 border-t border-slate-100 pt-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <li>• {{ c.lessonCount }} published lessons ({{ c.totalDurationMinutes }} mins)</li>
                <li>• {{ c.quizzes.length }} graded quiz(zes) · Passing {{ c.passingGrade }}%</li>
                <li>• Certificate: {{ c.certificateEnabled ? 'Included on completion' : 'Not enabled' }}</li>
                <li>• Sequential mode: {{ c.sequential ? 'Enabled' : 'Open order' }}</li>
                @if (c.accessDays) {
                  <li>• Access window: {{ c.accessDays }} days</li>
                }
              </ul>
            </div>
          </aside>
        </div>
      } @else {
        <p class="py-16 text-center text-sm text-slate-500">Loading course…</p>
      }

      @if (preview(); as lesson) {
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div class="panel max-h-[85vh] w-full max-w-2xl overflow-y-auto">
            <div class="flex items-start justify-between gap-4">
              <div>
                <span class="badge badge-ok">Free Preview</span>
                <h2 class="mt-2 text-xl font-bold">{{ lesson.title }}</h2>
              </div>
              <button type="button" (click)="preview.set(null)" class="btn-secondary !px-3 !py-1 !text-xs">Close</button>
            </div>
            <div class="mt-4 whitespace-pre-line rounded-xl bg-slate-50 p-4 text-xs leading-6 dark:bg-slate-950">
              {{ lesson.content || 'No text content provided.' }}
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class CourseDetailComponent implements OnInit {
  readonly api = inject(CourseApi);
  readonly auth = inject(AuthStore);
  private readonly learning = inject(LearningApi);
  private readonly commerce = inject(CommerceApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly course = signal<CourseDetailDto | null>(null);
  readonly preview = signal<LessonDto | null>(null);
  readonly enrolled = signal(false);
  readonly wishlisted = signal(false);
  readonly averageRating = signal(0);
  readonly reviewCount = signal(0);
  readonly reviews = signal<any[]>([]);
  readonly enrolling = signal(false);
  readonly actionMsg = signal('');
  readonly error = signal('');

  myRating = 5;
  myReview = '';

  async ngOnInit(): Promise<void> {
    const slug = this.route.snapshot.paramMap.get('slug') ?? '';
    try {
      const res = await this.api.getPublicCourse(slug);
      this.course.set(res.course);
      await this.loadLearningMeta(res.course.id);
    } catch (err) {
      this.error.set(extractApiError(err, 'Course not found.'));
    }
  }

  async loadLearningMeta(courseId: number): Promise<void> {
    const [comm, status] = await Promise.all([
      this.learning.getCommunity(courseId).catch(() => null),
      this.auth.isAuthenticated()
        ? this.learning.getEnrollmentStatus(courseId).catch(() => ({ enrolled: false }))
        : Promise.resolve({ enrolled: false }),
    ]);
    this.enrolled.set(Boolean(status.enrolled));
    if (comm) {
      this.wishlisted.set(Boolean(comm.wishlisted));
      this.averageRating.set(comm.averageRating);
      this.reviewCount.set(comm.reviewCount);
      this.reviews.set(comm.reviews);
    }
  }

  async enrollFree(c: CourseDetailDto): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/login'], { queryParams: { returnTo: `/courses/${c.slug}` } });
      return;
    }
    this.enrolling.set(true);
    this.actionMsg.set('');
    try {
      await this.learning.enroll(c.id);
      await this.router.navigate(['/learn', c.slug]);
    } catch (err) {
      this.actionMsg.set(extractApiError(err));
    } finally {
      this.enrolling.set(false);
    }
  }

  async buyNow(c: CourseDetailDto): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/login'], { queryParams: { returnTo: `/courses/${c.slug}` } });
      return;
    }
    this.enrolling.set(true);
    this.actionMsg.set('');
    try {
      const res = await this.commerce.checkoutCourse(c.id);
      if (res.order?.id) {
        await this.router.navigate(['/orders', res.order.id]);
      } else {
        await this.router.navigate(['/learn', c.slug]);
      }
    } catch (err) {
      this.actionMsg.set(extractApiError(err));
    } finally {
      this.enrolling.set(false);
    }
  }

  async addToCart(c: CourseDetailDto): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      await this.router.navigate(['/login'], { queryParams: { returnTo: `/courses/${c.slug}` } });
      return;
    }
    this.enrolling.set(true);
    this.actionMsg.set('');
    try {
      const res = await this.commerce.addToCart(c.id);
      this.actionMsg.set(res.message);
    } catch (err) {
      this.actionMsg.set(extractApiError(err));
    } finally {
      this.enrolling.set(false);
    }
  }

  async useMembership(c: CourseDetailDto): Promise<void> {
    this.enrolling.set(true);
    this.actionMsg.set('');
    try {
      await this.commerce.enrollViaMembership(c.id);
      await this.router.navigate(['/learn', c.slug]);
    } catch (err) {
      this.actionMsg.set(extractApiError(err));
    } finally {
      this.enrolling.set(false);
    }
  }

  async toggleWish(courseId: number): Promise<void> {
    try {
      const res = await this.learning.toggleWishlist(courseId);
      this.wishlisted.set(res.wishlisted);
    } catch (err) {
      this.actionMsg.set(extractApiError(err));
    }
  }

  async submitReview(courseId: number): Promise<void> {
    try {
      await this.learning.upsertReview(courseId, this.myRating, this.myReview);
      this.myReview = '';
      await this.loadLearningMeta(courseId);
    } catch (err) {
      this.actionMsg.set(extractApiError(err));
    }
  }

  async openPreview(slug: string, lessonId: number): Promise<void> {
    const res = await this.api.previewLesson(slug, lessonId);
    this.preview.set(res.lesson);
  }
}
