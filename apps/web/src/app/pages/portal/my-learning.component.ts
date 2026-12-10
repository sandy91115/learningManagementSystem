import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { AuthStore } from '../../core/services/auth.store';
import { CourseApi } from '../../core/services/course.api';
import { LearningApi, type EnrollmentSummary } from '../../core/services/learning.api';

@Component({
  selector: 'app-my-learning',
  imports: [RouterLink],
  template: `
    <div class="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Learner Workspace · learning-service</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.025em] text-slate-900 dark:text-white">
            Welcome, {{ auth.user()?.name }}
          </h1>
          <p class="mt-1 text-sm text-slate-500">
            {{ enrollments().length }} enrolled course(s) · {{ wishlist().length }} saved
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <a routerLink="/gradebook" class="btn-secondary !text-xs">Gradebook</a>
          <a routerLink="/calendar" class="btn-secondary !text-xs">Calendar (.ics)</a>
          <a routerLink="/profile" class="btn-secondary !text-xs">Profile & Security</a>
          @if (auth.canAccessStudio()) {
            <a routerLink="/admin" class="btn-primary !text-xs">Admin Studio</a>
          }
        </div>
      </div>

      @if (!auth.user()?.emailVerifiedAt) {
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <div>
            <p class="font-semibold">Your email address is not verified yet.</p>
            @if (verifyNotice()) { <p class="mt-1">{{ verifyNotice() }}</p> }
          </div>
          <button type="button" (click)="resend()" [disabled]="sending()" class="btn-secondary !py-1.5 !text-xs">
            {{ sending() ? 'Queueing…' : 'Send verification link' }}
          </button>
        </div>
      }

      @if (error()) {
        <p class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">{{ error() }}</p>
      }

      <div class="space-y-4">
        <h2 class="text-lg font-bold">Enrolled Courses</h2>
        <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          @for (e of enrollments(); track e.id) {
            <div class="panel flex flex-col justify-between !p-0 overflow-hidden">
              @if (e.coverUrl) {
                <img [src]="courseApi.mediaUrl(e.coverUrl)" [alt]="e.courseTitle" class="h-36 w-full object-cover" />
              } @else {
                <div class="flex h-36 items-end bg-gradient-to-br from-violet-600 to-slate-900 p-4 text-white">
                  <span class="text-xs font-semibold uppercase tracking-[0.12em] text-violet-200">{{ e.level }}</span>
                </div>
              }
              <div class="flex flex-1 flex-col justify-between p-5">
                <div>
                  <div class="flex items-center justify-between gap-2">
                    <span class="badge" [class]="e.completedAt ? 'badge-ok' : 'badge-violet'">
                      {{ e.completedAt ? 'Completed' : e.progressPercent + '% done' }}
                    </span>
                    <span class="text-[11px] text-slate-500">{{ e.completedLessons }}/{{ e.totalLessons }} lessons</span>
                  </div>
                  <h3 class="mt-2.5 text-base font-bold">{{ e.courseTitle }}</h3>
                  <div class="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div class="h-full rounded-full bg-violet-600 transition-all" [style.width.%]="e.progressPercent"></div>
                  </div>
                </div>
                <div class="mt-5 flex flex-wrap gap-2">
                  <a [routerLink]="['/learn', e.courseSlug]" class="btn-primary flex-1 !py-2 !text-xs">
                    {{ e.completedAt ? 'Review' : 'Continue →' }}
                  </a>
                  @if (e.certificateCode) {
                    <a [routerLink]="['/certificates', e.certificateCode]" class="btn-secondary !py-2 !text-xs">Certificate</a>
                  }
                  @if (e.retakeLimit > 0 && e.retakesUsed < e.retakeLimit && e.completedAt) {
                    <button type="button" (click)="retake(e.courseId)" class="btn-secondary !py-2 !text-xs">Retake</button>
                  }
                </div>
              </div>
            </div>
          } @empty {
            <div class="panel sm:col-span-2 lg:col-span-3 py-12 text-center">
              <p class="font-semibold">You haven't enrolled in any courses yet.</p>
              <a routerLink="/catalog" class="btn-primary mt-4 !text-xs">Browse Course Catalog →</a>
            </div>
          }
        </div>
      </div>

      @if (wishlist().length > 0) {
        <div class="space-y-4">
          <h2 class="text-lg font-bold">Saved Wishlist</h2>
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            @for (c of wishlist(); track c.id) {
              <a [routerLink]="['/courses', c.slug]" class="panel transition hover:border-violet-400">
                <span class="badge badge-violet capitalize">{{ c.level }}</span>
                <h3 class="mt-2 font-bold">{{ c.title }}</h3>
                <p class="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{{ courseApi.formatPrice(c.effectivePrice) }}</p>
              </a>
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class MyLearningComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly courseApi = inject(CourseApi);
  private readonly learning = inject(LearningApi);

  readonly enrollments = signal<EnrollmentSummary[]>([]);
  readonly wishlist = signal<CourseSummaryDto[]>([]);
  readonly sending = signal(false);
  readonly verifyNotice = signal('');
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    await this.auth.reloadProfile();
    await this.load();
  }

  async load(): Promise<void> {
    try {
      const [enr, wish] = await Promise.all([
        this.learning.getMyLearning(),
        this.learning.getMyWishlist().catch(() => ({ items: [] })),
      ]);
      this.enrollments.set(enr.enrollments);
      this.wishlist.set(wish.items);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load enrollments. Make sure learning-service is running (`pnpm dev:phase3`).'));
    }
  }

  async retake(courseId: number): Promise<void> {
    await this.learning.retakeCourse(courseId);
    await this.load();
  }

  async resend(): Promise<void> {
    this.sending.set(true);
    try {
      const res = await this.auth.resendVerification();
      this.verifyNotice.set(
        res.previewToken ? `${res.message} Dev token: ${res.previewToken} (paste on Profile page)` : res.message,
      );
    } catch (err) {
      this.verifyNotice.set(extractApiError(err));
    } finally {
      this.sending.set(false);
    }
  }
}
