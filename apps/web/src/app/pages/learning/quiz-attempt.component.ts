import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-quiz-attempt',
  imports: [RouterLink, FormsModule],
  template: `
    <div class="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      @if (error()) {
        <p class="panel text-sm text-rose-600">{{ error() }}</p>
      } @else if (data(); as d) {
        <div class="panel flex flex-wrap items-center justify-between gap-3">
          <div>
            <a [routerLink]="['/learn', d.courseSlug]" class="text-xs font-semibold text-violet-600 hover:underline">
              ← Back to {{ d.courseTitle }}
            </a>
            <h1 class="mt-1 text-2xl font-bold">{{ d.settings.title }}</h1>
            <p class="text-xs text-slate-500">
              {{ d.questionCount }} questions · Passing score {{ d.settings.passPercent }}%
              @if (d.settings.negativeMarking) { · Negative marking ON }
              @if (d.settings.partialMarking) { · Partial marking ON }
            </p>
          </div>
          @if (!d.attempt.submittedAt && remaining()) {
            <span class="badge badge-warn !px-3 !py-1.5 !text-xs font-mono">⏱ {{ remaining() }}</span>
          }
        </div>

        @if (d.attempt.submittedAt) {
          <div class="panel flex flex-wrap items-center justify-between gap-4">
            <div>
              <span class="badge" [class]="d.attempt.gradingStatus === 'pending_review' ? 'badge-warn' : d.attempt.passed ? 'badge-ok' : 'badge-down'">
                {{ d.attempt.gradingStatus === 'pending_review' ? 'Pending Manual Essay Review' : d.attempt.passed ? 'Passed' : 'Not Passed' }}
              </span>
              <p class="mt-2 text-3xl font-bold tabular-nums">{{ d.attempt.score ?? 0 }}%</p>
            </div>
            <a [routerLink]="['/learn', d.courseSlug]" class="btn-primary !text-xs">Return to Course</a>
          </div>
        }

        @for (q of d.items; track q.id; let i = $index) {
          <div class="panel space-y-3">
            <div class="flex items-start justify-between gap-2">
              <p class="text-sm font-bold">{{ i + 1 }}. {{ q.prompt }}</p>
              <span class="badge badge-muted shrink-0">{{ q.points }} pt</span>
            </div>

            @if (q.type === 'single' || q.type === 'boolean') {
              <div class="grid gap-2">
                @for (opt of q.options; track opt) {
                  <label class="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800">
                    <input
                      type="radio"
                      [name]="'q_' + q.id"
                      [disabled]="!!d.attempt.submittedAt"
                      [checked]="isSelected(q.id, opt)"
                      (change)="setSingle(q.id, opt)"
                    />
                    <span>{{ opt }}</span>
                  </label>
                }
              </div>
            } @else if (q.type === 'multiple') {
              <div class="grid gap-2">
                @for (opt of q.options; track opt) {
                  <label class="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs dark:border-slate-800">
                    <input
                      type="checkbox"
                      [disabled]="!!d.attempt.submittedAt"
                      [checked]="isSelected(q.id, opt)"
                      (change)="toggleMulti(q.id, opt)"
                    />
                    <span>{{ opt }}</span>
                  </label>
                }
              </div>
            } @else if (q.type === 'fill_blanks') {
              <input
                type="text"
                [disabled]="!!d.attempt.submittedAt"
                [ngModel]="getText(q.id)"
                (ngModelChange)="setSingle(q.id, $event)"
                placeholder="Type your answer…"
              />
            } @else {
              <textarea
                rows="4"
                [disabled]="!!d.attempt.submittedAt"
                [ngModel]="getText(q.id)"
                (ngModelChange)="setSingle(q.id, $event)"
                placeholder="Write your essay answer for instructor review…"
              ></textarea>
            }

            @if (!d.attempt.submittedAt && d.settings.instantCheck) {
              <button type="button" (click)="checkOne(d.attempt.id, q.id)" class="btn-secondary !py-1 !text-xs">
                Check answer
              </button>
              @if (checks[q.id]; as chk) {
                <p class="text-xs font-semibold" [class]="chk.isCorrect ? 'text-emerald-600' : 'text-amber-600'">
                  {{ chk.manual ? 'Essay responses are graded by an instructor.' : chk.isCorrect ? 'Correct!' : 'Not quite right.' }}
                  @if (chk.explanation) { <span class="block font-normal text-slate-500">{{ chk.explanation }}</span> }
                </p>
              }
            }

            @if (d.attempt.submittedAt && q.correctAnswers?.length) {
              <p class="text-xs text-emerald-700 dark:text-emerald-400">
                Correct answer: <strong>{{ q.correctAnswers.join(', ') }}</strong>
              </p>
            }
            @if (d.attempt.submittedAt && q.explanation) {
              <p class="text-xs text-slate-500">{{ q.explanation }}</p>
            }
          </div>
        }

        @if (!d.attempt.submittedAt) {
          <button type="button" (click)="submit(d.attempt.id)" [disabled]="submitting()" class="btn-primary w-full">
            {{ submitting() ? 'Submitting…' : 'Submit Quiz Attempt' }}
          </button>
        }
      }
    </div>
  `,
})
export class QuizAttemptComponent implements OnInit, OnDestroy {
  private readonly api = inject(LearningApi);
  private readonly route = inject(ActivatedRoute);

  readonly data = signal<any | null>(null);
  readonly remaining = signal('');
  readonly submitting = signal(false);
  readonly error = signal('');

  answers: Record<string, (string | number | boolean)[]> = {};
  checks: Record<number, any> = {};
  private timer: ReturnType<typeof setInterval> | null = null;

  async ngOnInit(): Promise<void> {
    const id = Number(this.route.snapshot.paramMap.get('attemptId') ?? '0');
    try {
      const res = await this.api.getAttempt(id);
      this.applyData(res);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load quiz attempt.'));
    }
  }

  ngOnDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private applyData(res: any): void {
    this.data.set(res);
    this.answers = { ...(res.attempt.answers ?? {}) };
    if (this.timer) clearInterval(this.timer);
    if (!res.attempt.submittedAt && res.deadline) {
      const target = new Date(res.deadline).getTime();
      const update = () => {
        const diff = Math.max(0, Math.floor((target - Date.now()) / 1000));
        const m = String(Math.floor(diff / 60)).padStart(2, '0');
        const s = String(diff % 60).padStart(2, '0');
        this.remaining.set(`${m}:${s}`);
      };
      update();
      this.timer = setInterval(update, 1000);
    }
  }

  isSelected(qId: number, opt: string): boolean {
    return (this.answers[String(qId)] ?? []).includes(opt);
  }

  getText(qId: number): string {
    return String(this.answers[String(qId)]?.[0] ?? '');
  }

  setSingle(qId: number, val: string): void {
    this.answers[String(qId)] = [val];
  }

  toggleMulti(qId: number, opt: string): void {
    const current = new Set(this.answers[String(qId)] ?? []);
    if (current.has(opt)) current.delete(opt);
    else current.add(opt);
    this.answers[String(qId)] = [...current];
  }

  async checkOne(attemptId: number, qId: number): Promise<void> {
    this.checks[qId] = await this.api.checkQuestion(attemptId, qId, this.answers[String(qId)] ?? []);
  }

  async submit(attemptId: number): Promise<void> {
    this.submitting.set(true);
    try {
      const res = await this.api.submitAttempt(attemptId, this.answers);
      this.applyData(res);
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.submitting.set(false);
    }
  }
}
