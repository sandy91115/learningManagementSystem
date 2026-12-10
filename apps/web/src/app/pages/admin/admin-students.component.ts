import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-admin-students',
  imports: [FormsModule, DatePipe, RouterLink],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Roster &amp; Access Control</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Students &amp; Enrollments
        </h1>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          <p>{{ notice() }}</p>
          @if (notFoundEmails().length > 0) {
            <p class="mt-1 font-medium text-amber-800 dark:text-amber-300">
              Not found: {{ notFoundEmails().join(', ') }}
            </p>
          }
        </div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {{ error() }}
        </div>
      }

      <div class="grid gap-5 lg:grid-cols-2">
        <!-- Single Grant -->
        <form (ngSubmit)="grantSingle()" class="panel space-y-3">
          <h2 class="text-sm font-bold text-slate-900 dark:text-white">Grant Single Enrollment</h2>
          <label class="field-label">
            Course
            <select [(ngModel)]="single.courseId" name="singleCourse" required>
              @for (c of courses(); track c.id) {
                <option [ngValue]="c.id">{{ c.title }}</option>
              }
            </select>
          </label>
          <label class="field-label">
            Registered learner email
            <input type="email" [(ngModel)]="single.email" name="singleEmail" required placeholder="student@example.com" />
          </label>
          <label class="field-label">
            Expiry date (optional — blank for lifetime)
            <input type="datetime-local" [(ngModel)]="single.expiresAt" name="singleExpiresAt" />
          </label>
          <button type="submit" [disabled]="submittingSingle() || !single.courseId" class="btn-primary !text-xs">
            {{ submittingSingle() ? 'Granting…' : 'Grant access' }}
          </button>
        </form>

        <!-- Bulk Enroll -->
        <form (ngSubmit)="runBulkEnroll()" class="panel space-y-3">
          <h2 class="text-sm font-bold text-slate-900 dark:text-white">Bulk Enroll Learners</h2>
          <label class="field-label">
            Course
            <select [(ngModel)]="bulk.courseId" name="bulkCourse" required>
              @for (c of courses(); track c.id) {
                <option [ngValue]="c.id">{{ c.title }}</option>
              }
            </select>
          </label>
          <label class="field-label">
            Emails (comma or newline separated, up to 500)
            <textarea [(ngModel)]="bulk.rawEmails" name="bulkEmails" rows="4" required placeholder="alice@example.com&#10;bob@example.com"></textarea>
          </label>
          <button type="submit" [disabled]="submittingBulk() || !bulk.courseId" class="btn-primary !text-xs">
            {{ submittingBulk() ? 'Enrolling…' : 'Run bulk enroll' }}
          </button>
        </form>
      </div>

      <!-- Enrollments Table -->
      <section class="panel space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-bold text-slate-900 dark:text-white">Enrollments ({{ total() }})</h2>
          <form (ngSubmit)="load()" class="flex flex-wrap items-center gap-2">
            <select [ngModel]="filterCourseId()" (ngModelChange)="filterCourseId.set($event); load()" name="fCourse" class="!w-52 !py-1.5 !text-xs">
              <option [ngValue]="0">All managed courses</option>
              @for (c of courses(); track c.id) {
                <option [ngValue]="c.id">{{ c.title }}</option>
              }
            </select>
            <select [ngModel]="filterStatus()" (ngModelChange)="filterStatus.set($event); load()" name="fStatus" class="!w-36 !py-1.5 !text-xs">
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="suspended">Suspended</option>
              <option value="revoked">Revoked</option>
            </select>
            <input
              type="text"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              name="fSearch"
              placeholder="Search student or course…"
              class="!w-52 !py-1.5 !text-xs"
            />
            <button type="submit" class="btn-secondary !py-1.5 !text-xs">Search</button>
          </form>
        </div>

        @if (loading()) {
          <p class="text-xs text-slate-500">Loading enrollments…</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Course</th>
                  <th>Progress</th>
                  <th>Enrolled / Expiry</th>
                  <th>Certificate</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                @for (row of items(); track row.id) {
                  <tr>
                    <td>
                      <p class="font-semibold text-slate-900 dark:text-white">{{ row.userName }}</p>
                      <p class="text-[11px] text-slate-500">{{ row.userEmail }}</p>
                    </td>
                    <td>{{ row.courseTitle }}</td>
                    <td>
                      <div class="w-28 space-y-1">
                        <div class="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div class="h-full rounded-full bg-violet-600" [style.width.%]="row.progressPercent"></div>
                        </div>
                        <p class="text-[11px] text-slate-500">
                          {{ row.completedLessons }}/{{ row.totalLessons }} ({{ row.progressPercent }}%)
                        </p>
                      </div>
                    </td>
                    <td class="text-[11px] text-slate-500">
                      <p>{{ row.createdAt | date: 'mediumDate' }}</p>
                      <p>{{ row.expiresAt ? 'Exp: ' + (row.expiresAt | date: 'mediumDate') : 'Lifetime' }}</p>
                    </td>
                    <td>
                      @if (row.certificateCode) {
                        <a [routerLink]="['/certificates', row.certificateCode]" class="font-semibold text-violet-600 hover:underline">
                          Issued ↗
                        </a>
                      } @else if (row.completedAt) {
                        <span class="badge badge-ok">Completed</span>
                      } @else {
                        <span class="text-slate-400">—</span>
                      }
                    </td>
                    <td>
                      <select
                        [ngModel]="row.status"
                        (ngModelChange)="changeStatus(row.id, $event)"
                        [disabled]="updatingId() === row.id"
                        class="!w-32 !py-1 !text-xs"
                      >
                        <option value="active">Active</option>
                        <option value="suspended">Suspended</option>
                        <option value="revoked">Revoked</option>
                      </select>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="py-8 text-center text-xs text-slate-500">
                      No enrollments found.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  `,
})
export class AdminStudentsComponent implements OnInit {
  private readonly courseApi = inject(CourseApi);
  private readonly learning = inject(LearningApi);

  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly items = signal<any[]>([]);
  readonly total = signal(0);
  readonly filterCourseId = signal(0);
  readonly filterStatus = signal('all');
  readonly search = signal('');
  readonly loading = signal(false);
  readonly submittingSingle = signal(false);
  readonly submittingBulk = signal(false);
  readonly updatingId = signal<number | null>(null);
  readonly notice = signal('');
  readonly notFoundEmails = signal<string[]>([]);
  readonly error = signal('');

  single = { courseId: 0, email: '', expiresAt: '' };
  bulk = { courseId: 0, rawEmails: '' };

  async ngOnInit(): Promise<void> {
    try {
      const res = await this.courseApi.listAdminCourses({ page: 1, limit: 100 });
      this.courses.set(res.items);
      const firstId = res.items[0]?.id ?? 0;
      this.single.courseId = firstId;
      this.bulk.courseId = firstId;
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to load managed courses.'));
    }
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.learning.listEnrollments({
        courseId: this.filterCourseId() || undefined,
        status: this.filterStatus(),
        search: this.search().trim() || undefined,
      });
      this.items.set(res.items);
      this.total.set(res.total);
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to load enrollments.'));
    } finally {
      this.loading.set(false);
    }
  }

  async grantSingle(): Promise<void> {
    if (!this.single.courseId || !this.single.email.trim()) return;
    this.submittingSingle.set(true);
    this.error.set('');
    this.notice.set('');
    this.notFoundEmails.set([]);
    try {
      const res = await this.learning.grantEnrollment({
        courseId: Number(this.single.courseId),
        email: this.single.email.trim(),
        expiresAt: this.single.expiresAt ? new Date(this.single.expiresAt).toISOString() : null,
      });
      this.single.email = '';
      this.single.expiresAt = '';
      this.notice.set(res.message || 'Enrollment granted.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to grant enrollment.'));
    } finally {
      this.submittingSingle.set(false);
    }
  }

  async runBulkEnroll(): Promise<void> {
    const emails = this.bulk.rawEmails
      .split(/[\r\n,;]+/)
      .map((e) => e.trim())
      .filter((e) => e.includes('@'));
    if (!this.bulk.courseId || emails.length === 0) {
      this.error.set('Enter at least one valid email address.');
      return;
    }
    this.submittingBulk.set(true);
    this.error.set('');
    this.notice.set('');
    this.notFoundEmails.set([]);
    try {
      const res = await this.learning.bulkEnroll({
        courseId: Number(this.bulk.courseId),
        emails,
      });
      this.bulk.rawEmails = '';
      this.notice.set(res.message);
      this.notFoundEmails.set(res.notFound ?? []);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Bulk enrollment failed.'));
    } finally {
      this.submittingBulk.set(false);
    }
  }

  async changeStatus(enrollmentId: number, status: string): Promise<void> {
    this.updatingId.set(enrollmentId);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.learning.updateEnrollment(enrollmentId, { status });
      this.notice.set(res.message || 'Enrollment updated.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to update enrollment status.'));
      await this.load();
    } finally {
      this.updatingId.set(null);
    }
  }
}
