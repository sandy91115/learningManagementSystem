import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-admin-assignments',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Learning Delivery &amp; Assessment</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Assignments &amp; Grading
        </h1>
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

      <!-- Manage Course Assignments -->
      <section class="panel space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900 dark:text-white">Course Assignments</h2>
            <p class="text-xs text-slate-500">Create or remove assignments for a managed course.</p>
          </div>
          <select
            [ngModel]="manageCourseId()"
            (ngModelChange)="onManageCourseChange($event)"
            class="!w-72 !py-2 !text-xs"
          >
            @for (c of courses(); track c.id) {
              <option [ngValue]="c.id">{{ c.title }}</option>
            } @empty {
              <option [ngValue]="0">No managed courses</option>
            }
          </select>
        </div>

        @if (manageCourseId() > 0) {
          <form (ngSubmit)="createAssignment()" class="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-6 dark:border-slate-800">
            <label class="field-label sm:col-span-4">
              Assignment title
              <input type="text" [(ngModel)]="draft.title" name="title" required placeholder="e.g. Build a NestJS gRPC Health Probe" />
            </label>
            <label class="field-label sm:col-span-2">
              Due date (optional)
              <input type="datetime-local" [(ngModel)]="draft.dueAt" name="dueAt" />
            </label>
            <label class="field-label sm:col-span-6">
              Instructions
              <textarea [(ngModel)]="draft.instructions" name="instructions" rows="2" required placeholder="Describe deliverables, rubric, and formatting expectations…"></textarea>
            </label>
            <label class="field-label">
              Pass %
              <input type="number" [(ngModel)]="draft.passPercent" name="passPercent" min="1" max="100" />
            </label>
            <label class="field-label">
              Max attempts
              <input type="number" [(ngModel)]="draft.maxAttempts" name="maxAttempts" min="1" max="20" />
            </label>
            <label class="field-label">
              Max files
              <input type="number" [(ngModel)]="draft.maxFiles" name="maxFiles" min="1" max="10" />
            </label>
            <label class="field-label">
              Max MB/file
              <input type="number" [(ngModel)]="draft.maxFileMb" name="maxFileMb" min="1" max="100" />
            </label>
            <label class="flex items-center gap-2 pt-5 text-xs sm:col-span-1">
              <input type="checkbox" [(ngModel)]="draft.allowFileUpload" name="allowFileUpload" />
              Allow files
            </label>
            <div class="flex items-end justify-end sm:col-span-1">
              <button type="submit" [disabled]="creating()" class="btn-primary w-full !py-2 !text-xs">
                {{ creating() ? 'Saving…' : '+ Create' }}
              </button>
            </div>
          </form>

          <div class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            @for (a of assignments(); track a.id) {
              <div class="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs">
                <div class="space-y-1">
                  <p class="font-semibold text-slate-900 dark:text-white">{{ a.title }}</p>
                  <p class="text-slate-600 dark:text-slate-300">{{ a.instructions }}</p>
                  <p class="text-[11px] text-slate-500">
                    Pass {{ a.passPercent }}% · Max attempts: {{ a.maxAttempts }} ·
                    {{ a.allowFileUpload ? 'Files up to ' + a.maxFiles + ' × ' + a.maxFileMb + 'MB' : 'Text only' }} ·
                    Submissions: {{ a.submissionCount }}
                    @if (a.dueAt) {
                      · Due {{ a.dueAt | date: 'medium' }}
                    }
                  </p>
                  @if (a.referenceUrl) {
                    <button type="button" (click)="downloadFile(a.referenceUrl, a.referenceName || 'reference')" class="font-semibold text-violet-600 hover:underline">
                      Download reference ({{ a.referenceName }})
                    </button>
                  }
                </div>
                <button
                  type="button"
                  (click)="deleteAssignment(a.id)"
                  [disabled]="a.submissionCount > 0"
                  class="btn-danger"
                  [title]="a.submissionCount > 0 ? 'Cannot delete after submissions exist' : 'Delete assignment'"
                >
                  Delete
                </button>
              </div>
            } @empty {
              <p class="px-4 py-4 text-xs text-slate-500">No assignments created for this course yet.</p>
            }
          </div>
        }
      </section>

      <!-- Submissions Grading Queue -->
      <section class="panel space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900 dark:text-white">
              Submissions Queue ({{ totalSubmissions() }})
            </h2>
            <p class="text-xs text-slate-500">Download learner attachments and publish scores (0–100%).</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <select [ngModel]="filterCourseId()" (ngModelChange)="filterCourseId.set($event); loadSubmissions()" class="!w-56 !py-1.5 !text-xs">
              <option [ngValue]="0">All managed courses</option>
              @for (c of courses(); track c.id) {
                <option [ngValue]="c.id">{{ c.title }}</option>
              }
            </select>
            <select [ngModel]="filterStatus()" (ngModelChange)="filterStatus.set($event); loadSubmissions()" class="!w-36 !py-1.5 !text-xs">
              <option value="pending">Pending</option>
              <option value="graded">Graded</option>
              <option value="all">All</option>
            </select>
          </div>
        </div>

        @if (loadingQueue()) {
          <p class="text-xs text-slate-500">Loading submissions…</p>
        } @else {
          <div class="space-y-4">
            @for (sub of submissions(); track sub.id) {
              <article class="rounded-xl border border-slate-200 p-4 space-y-3 dark:border-slate-800">
                <div class="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p class="text-sm font-bold text-slate-900 dark:text-white">{{ sub.assignmentTitle }}</p>
                    <p class="text-xs text-slate-500">
                      {{ sub.courseTitle }} · <strong>{{ sub.userName }}</strong> ({{ sub.userEmail }}) ·
                      Attempt #{{ sub.attemptCount }} · Submitted {{ sub.submittedAt | date: 'medium' }}
                    </p>
                  </div>
                  @if (sub.grade === null) {
                    <span class="badge badge-warn">Pending review</span>
                  } @else {
                    <span class="badge" [class]="sub.grade >= sub.passPercent ? 'badge-ok' : 'badge-down'">
                      Graded {{ sub.grade }}% (pass {{ sub.passPercent }}%)
                    </span>
                  }
                </div>

                @if (sub.body) {
                  <div class="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-900 dark:text-slate-200">{{ sub.body }}</div>
                }

                @if (sub.files?.length > 0) {
                  <div class="flex flex-wrap gap-2">
                    @for (f of sub.files; track f.id) {
                      <button
                        type="button"
                        (click)="downloadFile(f.url, f.originalName)"
                        class="btn-secondary !px-3 !py-1 !text-[11px]"
                      >
                        ↓ {{ f.originalName }} ({{ formatKb(f.size) }})
                      </button>
                    }
                  </div>
                }

                <div class="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-12 dark:border-slate-800">
                  <label class="field-label sm:col-span-2">
                    Grade (%)
                    <input
                      type="number"
                      min="0"
                      max="100"
                      [ngModel]="gradeDraft[sub.id]"
                      (ngModelChange)="gradeDraft[sub.id] = $event"
                    />
                  </label>
                  <label class="field-label sm:col-span-8">
                    Feedback
                    <input
                      type="text"
                      [ngModel]="feedbackDraft[sub.id]"
                      (ngModelChange)="feedbackDraft[sub.id] = $event"
                      placeholder="Optional written feedback for learner…"
                    />
                  </label>
                  <div class="flex items-end sm:col-span-2">
                    <button
                      type="button"
                      (click)="saveGrade(sub.id)"
                      [disabled]="savingId() === sub.id"
                      class="btn-primary w-full !py-2 !text-xs"
                    >
                      {{ savingId() === sub.id ? 'Saving…' : 'Save grade' }}
                    </button>
                  </div>
                </div>
              </article>
            } @empty {
              <p class="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-xs text-slate-500 dark:border-slate-800">
                No assignment submissions match the selected filters.
              </p>
            }
          </div>
        }
      </section>
    </div>
  `,
})
export class AdminAssignmentsComponent implements OnInit {
  private readonly courseApi = inject(CourseApi);
  private readonly learning = inject(LearningApi);
  private readonly route = inject(ActivatedRoute);

  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly manageCourseId = signal(0);
  readonly assignments = signal<any[]>([]);
  readonly filterCourseId = signal(0);
  readonly filterStatus = signal<'pending' | 'graded' | 'all'>('pending');
  readonly submissions = signal<any[]>([]);
  readonly totalSubmissions = signal(0);
  readonly loadingQueue = signal(false);
  readonly creating = signal(false);
  readonly savingId = signal<number | null>(null);
  readonly notice = signal('');
  readonly error = signal('');

  gradeDraft: Record<number, number> = {};
  feedbackDraft: Record<number, string> = {};

  draft = {
    title: '',
    instructions: '',
    passPercent: 60,
    dueAt: '',
    maxAttempts: 2,
    maxFiles: 3,
    maxFileMb: 10,
    allowFileUpload: true,
  };

  async ngOnInit(): Promise<void> {
    try {
      const res = await this.courseApi.listAdminCourses({ page: 1, limit: 100 });
      this.courses.set(res.items);
      const qCourse = Number(this.route.snapshot.queryParamMap.get('courseId') || 0);
      const initial = qCourse && res.items.some((c) => c.id === qCourse) ? qCourse : (res.items[0]?.id ?? 0);
      this.manageCourseId.set(initial);
      if (qCourse > 0) this.filterCourseId.set(qCourse);
      await Promise.all([initial > 0 ? this.loadAssignments(initial) : Promise.resolve(), this.loadSubmissions()]);
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to load courses.'));
    }
  }

  async onManageCourseChange(courseId: number): Promise<void> {
    this.manageCourseId.set(Number(courseId) || 0);
    await this.loadAssignments(this.manageCourseId());
  }

  async loadAssignments(courseId: number): Promise<void> {
    if (!courseId) {
      this.assignments.set([]);
      return;
    }
    try {
      const res = await this.learning.listCourseAssignments(courseId);
      this.assignments.set(res.items);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load course assignments.'));
    }
  }

  async createAssignment(): Promise<void> {
    const courseId = this.manageCourseId();
    if (!courseId || !this.draft.title.trim() || !this.draft.instructions.trim()) return;
    this.creating.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      await this.learning.createAssignment(courseId, {
        title: this.draft.title.trim(),
        instructions: this.draft.instructions.trim(),
        passPercent: Number(this.draft.passPercent) || 60,
        dueAt: this.draft.dueAt ? new Date(this.draft.dueAt).toISOString() : null,
        maxAttempts: Number(this.draft.maxAttempts) || 1,
        maxFiles: Number(this.draft.maxFiles) || 3,
        maxFileMb: Number(this.draft.maxFileMb) || 10,
        allowFileUpload: Boolean(this.draft.allowFileUpload),
      });
      this.draft.title = '';
      this.draft.instructions = '';
      this.draft.dueAt = '';
      this.notice.set('Assignment created.');
      await this.loadAssignments(courseId);
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to create assignment.'));
    } finally {
      this.creating.set(false);
    }
  }

  async deleteAssignment(assignmentId: number): Promise<void> {
    const courseId = this.manageCourseId();
    if (!courseId) return;
    this.error.set('');
    this.notice.set('');
    try {
      await this.learning.deleteAssignment(courseId, assignmentId);
      this.notice.set('Assignment deleted.');
      await this.loadAssignments(courseId);
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to delete assignment.'));
    }
  }

  async loadSubmissions(): Promise<void> {
    this.loadingQueue.set(true);
    this.error.set('');
    try {
      const res = await this.learning.listAdminSubmissions({
        courseId: this.filterCourseId() || undefined,
        status: this.filterStatus(),
      });
      this.submissions.set(res.items);
      this.totalSubmissions.set(res.total);
      for (const s of res.items) {
        this.gradeDraft[s.id] = s.grade ?? s.passPercent ?? 70;
        this.feedbackDraft[s.id] = s.feedback ?? '';
      }
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to load submissions queue.'));
    } finally {
      this.loadingQueue.set(false);
    }
  }

  async saveGrade(submissionId: number): Promise<void> {
    this.savingId.set(submissionId);
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.learning.gradeSubmission(
        submissionId,
        Number(this.gradeDraft[submissionId] ?? 0),
        this.feedbackDraft[submissionId] ?? '',
      );
      this.notice.set(res.message || 'Submission graded.');
      await this.loadSubmissions();
    } catch (err) {
      this.error.set(extractApiError(err, 'Failed to save grade.'));
    } finally {
      this.savingId.set(null);
    }
  }

  async downloadFile(urlPath: string, filename: string): Promise<void> {
    try {
      const blob = await this.learning.downloadAuthorizedBlob(urlPath);
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to download file.'));
    }
  }

  formatKb(bytes: number): string {
    if (!bytes) return '0 KB';
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
}
