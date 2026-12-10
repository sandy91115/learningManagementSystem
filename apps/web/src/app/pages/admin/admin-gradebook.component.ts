import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { AuthStore } from '../../core/services/auth.store';
import { CourseApi } from '../../core/services/course.api';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-admin-gradebook',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Cohort Performance</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Admin Gradebook
          </h1>
        </div>
        <button type="button" (click)="exportCsv()" [disabled]="exporting()" class="btn-secondary !text-xs">
          {{ exporting() ? 'Exporting…' : '↓ Export CSV' }}
        </button>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {{ notice() }}
        </div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {{ error() }}
        </div>
      }

      <!-- Weights Configuration -->
      <section class="panel space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-sm font-bold text-slate-900 dark:text-white">Weighted Evaluation Formula</h2>
            <p class="text-xs text-slate-500">Missing components (e.g. courses without quizzes) are normalized automatically across active weights.</p>
          </div>
          <span class="badge badge-violet">Total: {{ weights.lessons + weights.quizzes + weights.assignments }}%</span>
        </div>

        @if (auth.hasPermission('gradebook.configure')) {
          <form (ngSubmit)="saveWeights()" class="grid gap-3 sm:grid-cols-4">
            <label class="field-label">
              Lessons weight (%)
              <input type="number" [(ngModel)]="weights.lessons" name="lessons" min="0" max="100" />
            </label>
            <label class="field-label">
              Quizzes weight (%)
              <input type="number" [(ngModel)]="weights.quizzes" name="quizzes" min="0" max="100" />
            </label>
            <label class="field-label">
              Assignments weight (%)
              <input type="number" [(ngModel)]="weights.assignments" name="assignments" min="0" max="100" />
            </label>
            <div class="flex items-end">
              <button type="submit" [disabled]="savingWeights()" class="btn-primary w-full !py-2 !text-xs">
                {{ savingWeights() ? 'Saving…' : 'Update weights' }}
              </button>
            </div>
          </form>
        } @else {
          <div class="flex flex-wrap gap-2 text-xs">
            <span class="badge badge-muted">Lessons: {{ weights.lessons }}%</span>
            <span class="badge badge-muted">Quizzes: {{ weights.quizzes }}%</span>
            <span class="badge badge-muted">Assignments: {{ weights.assignments }}%</span>
          </div>
        }

        @if (scale().length > 0) {
          <div class="flex flex-wrap gap-1.5 pt-1 text-[11px]">
            @for (b of scale(); track b.letter) {
              <span class="rounded-md border border-slate-200 px-2 py-0.5 text-slate-600 dark:border-slate-700 dark:text-slate-300">
                <strong>{{ b.letter }}</strong> ≥ {{ b.min }}% ({{ b.gpa.toFixed(1) }})
              </span>
            }
          </div>
        }
      </section>

      <!-- Filters & Table -->
      <section class="panel space-y-4">
        <form (ngSubmit)="load()" class="flex flex-wrap items-center gap-2.5">
          <select [ngModel]="filterCourseId()" (ngModelChange)="filterCourseId.set($event); load()" name="courseId" class="!w-64 !py-2 !text-xs">
            <option [ngValue]="0">All managed courses</option>
            @for (c of courses(); track c.id) {
              <option [ngValue]="c.id">{{ c.title }}</option>
            }
          </select>
          <input
            type="text"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            name="search"
            placeholder="Search learner name, email, or course…"
            class="min-w-56 flex-1 !py-2 !text-xs"
          />
          <button type="submit" class="btn-secondary !py-2 !text-xs">Filter</button>
        </form>

        @if (loading()) {
          <p class="text-xs text-slate-500">Calculating gradebook…</p>
        } @else {
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Learner</th>
                  <th>Course</th>
                  <th>Lessons</th>
                  <th>Quizzes</th>
                  <th>Assignments</th>
                  <th>Final</th>
                  <th>Grade</th>
                  <th>Certificate</th>
                </tr>
              </thead>
              <tbody>
                @for (row of rows(); track row.enrollmentId) {
                  <tr>
                    <td>
                      <p class="font-semibold text-slate-900 dark:text-white">{{ row.userName }}</p>
                      <p class="text-[11px] text-slate-500">{{ row.userEmail }}</p>
                    </td>
                    <td>{{ row.courseTitle }}</td>
                    <td>{{ row.lessonPercent }}%</td>
                    <td>{{ row.quizPercent === null ? '—' : row.quizPercent + '%' }}</td>
                    <td>{{ row.assignmentPercent === null ? '—' : row.assignmentPercent + '%' }}</td>
                    <td class="font-bold">{{ row.finalScore }}%</td>
                    <td>
                      <span class="badge" [class]="row.finalScore >= 70 ? 'badge-ok' : row.finalScore >= 50 ? 'badge-warn' : 'badge-down'">
                        {{ row.letter }} · {{ row.gpa.toFixed(1) }}
                      </span>
                    </td>
                    <td>
                      @if (row.certificateCode) {
                        <a [routerLink]="['/certificates', row.certificateCode]" class="font-semibold text-violet-600 hover:underline">
                          View ↗
                        </a>
                      } @else {
                        <span class="text-slate-400">—</span>
                      }
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="8" class="py-8 text-center text-xs text-slate-500">
                      No active or completed enrollments found for these filters.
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
export class AdminGradebookComponent implements OnInit {
  readonly auth = inject(AuthStore);
  private readonly courseApi = inject(CourseApi);
  private readonly learning = inject(LearningApi);

  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly filterCourseId = signal(0);
  readonly search = signal('');
  readonly rows = signal<any[]>([]);
  readonly scale = signal<Array<{ letter: string; min: number; gpa: number }>>([]);
  readonly loading = signal(false);
  readonly savingWeights = signal(false);
  readonly exporting = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  weights = { lessons: 20, quizzes: 50, assignments: 30 };

  async ngOnInit(): Promise<void> {
    try {
      const res = await this.courseApi.listAdminCourses({ page: 1, limit: 100 });
      this.courses.set(res.items);
    } catch {
      // ignore optional course dropdown failure
    }
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.learning.getAdminGradebook({
        courseId: this.filterCourseId() || undefined,
        search: this.search().trim() || undefined,
      });
      this.rows.set(res.rows ?? []);
      if (res.config?.weights) this.weights = { ...res.config.weights };
      if (Array.isArray(res.config?.scale)) this.scale.set(res.config.scale);
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to load admin gradebook.'));
    } finally {
      this.loading.set(false);
    }
  }

  async saveWeights(): Promise<void> {
    this.savingWeights.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await this.learning.updateGradebookWeights({
        lessons: Number(this.weights.lessons) || 0,
        quizzes: Number(this.weights.quizzes) || 0,
        assignments: Number(this.weights.assignments) || 0,
      });
      this.notice.set('Gradebook weights updated.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to update weights.'));
    } finally {
      this.savingWeights.set(false);
    }
  }

  async exportCsv(): Promise<void> {
    this.exporting.set(true);
    this.error.set('');
    try {
      const blob = await this.learning.exportAdminGradebookCsv({
        courseId: this.filterCourseId() || undefined,
        search: this.search().trim() || undefined,
      });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = 'lokshala-gradebook.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to export CSV.'));
    } finally {
      this.exporting.set(false);
    }
  }
}
