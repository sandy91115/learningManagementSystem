import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-admin-quiz-grading',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Manual Evaluation</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Manual Quiz Grading ({{ total() }})
          </h1>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select [ngModel]="filterCourseId()" (ngModelChange)="filterCourseId.set($event); load()" class="!w-56 !py-2 !text-xs">
            <option [ngValue]="0">All managed courses</option>
            @for (c of courses(); track c.id) {
              <option [ngValue]="c.id">{{ c.title }}</option>
            }
          </select>
          <select [ngModel]="filterStatus()" (ngModelChange)="filterStatus.set($event); load()" class="!w-40 !py-2 !text-xs">
            <option value="pending">Pending review</option>
            <option value="graded">Graded</option>
            <option value="all">All attempts</option>
          </select>
        </div>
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

      @if (loading()) {
        <p class="text-xs text-slate-500">Loading quiz attempts…</p>
      } @else {
        <div class="space-y-4">
          @for (item of items(); track item.id) {
            <article class="panel space-y-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ item.quizTitle }}</h2>
                  <p class="text-xs text-slate-500">
                    {{ item.courseTitle }} · <strong>{{ item.userName }}</strong> ({{ item.userEmail }}) ·
                    Submitted {{ item.submittedAt | date: 'medium' }}
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  @if (item.gradingStatus === 'pending_review') {
                    <span class="badge badge-warn">Pending review</span>
                  } @else {
                    <span class="badge" [class]="item.passed ? 'badge-ok' : 'badge-down'">
                      {{ item.score }}% · {{ item.passed ? 'Passed' : 'Failed' }}
                    </span>
                  }
                  <span class="badge badge-muted">Pass {{ item.passPercent }}%</span>
                </div>
              </div>

              @if (item.essayQuestions?.length > 0) {
                <div class="space-y-3">
                  @for (q of item.essayQuestions; track q.id) {
                    <div class="rounded-xl border border-slate-200 p-3.5 space-y-2 dark:border-slate-800">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <p class="text-xs font-semibold text-slate-900 dark:text-white">{{ q.prompt }}</p>
                        <span class="text-[11px] font-medium text-slate-500">Max {{ q.points }} pts</span>
                      </div>
                      <p class="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                        {{ q.answer || '(No response entered)' }}
                      </p>
                      <label class="field-label !max-w-44">
                        Awarded points (0–{{ q.points }})
                        <input
                          type="number"
                          min="0"
                          [max]="q.points"
                          step="0.5"
                          [ngModel]="getScore(item.id, q.id)"
                          (ngModelChange)="setScore(item.id, q.id, $event)"
                        />
                      </label>
                    </div>
                  }
                </div>

                <div class="flex justify-end">
                  <button
                    type="button"
                    (click)="save(item.id)"
                    [disabled]="savingId() === item.id"
                    class="btn-primary !text-xs"
                  >
                    {{ savingId() === item.id ? 'Recalculating…' : 'Save & Recalculate' }}
                  </button>
                </div>
              } @else {
                <p class="text-xs text-slate-500">Auto-graded attempt (no essay questions).</p>
              }
            </article>
          } @empty {
            <div class="panel py-10 text-center text-xs text-slate-500">
              No submitted quiz attempts match the current filters.
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class AdminQuizGradingComponent implements OnInit {
  private readonly courseApi = inject(CourseApi);
  private readonly learning = inject(LearningApi);

  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly filterCourseId = signal(0);
  readonly filterStatus = signal<'pending' | 'graded' | 'all'>('pending');
  readonly items = signal<any[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly savingId = signal<number | null>(null);
  readonly notice = signal('');
  readonly error = signal('');

  private draftScores: Record<number, Record<string, number>> = {};

  async ngOnInit(): Promise<void> {
    try {
      const res = await this.courseApi.listAdminCourses({ page: 1, limit: 100 });
      this.courses.set(res.items);
    } catch {
      // Keep filter functional with "All managed courses"
    }
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const res = await this.learning.listQuizGrading({
        courseId: this.filterCourseId() || undefined,
        status: this.filterStatus(),
      });
      this.items.set(res.items);
      this.total.set(res.total);
      this.draftScores = {};
      for (const item of res.items) {
        const entry: Record<string, number> = {};
        for (const q of item.essayQuestions ?? []) {
          entry[String(q.id)] = Number(q.awarded ?? 0);
        }
        this.draftScores[item.id] = entry;
      }
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load quiz grading queue.'));
    } finally {
      this.loading.set(false);
    }
  }

  getScore(attemptId: number, questionId: number): number {
    return this.draftScores[attemptId]?.[String(questionId)] ?? 0;
  }

  setScore(attemptId: number, questionId: number, value: number): void {
    this.draftScores[attemptId] ??= {};
    this.draftScores[attemptId][String(questionId)] = Number(value) || 0;
  }

  async save(attemptId: number): Promise<void> {
    this.savingId.set(attemptId);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.learning.gradeQuizAttempt(attemptId, this.draftScores[attemptId] ?? {});
      this.notice.set(res.message || 'Quiz attempt graded and course completion refreshed.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to save manual quiz scores.'));
    } finally {
      this.savingId.set(null);
    }
  }
}
