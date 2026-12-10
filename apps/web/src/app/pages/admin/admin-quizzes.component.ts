import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { QuestionDto, QuizDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-quizzes',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Course Studio · Exam Engine Config</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">Quiz Library</h1>
        </div>
        <button type="button" (click)="resetForm()" class="btn-secondary !text-xs">+ New standalone quiz</button>
      </div>

      @if (notice()) { <p class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{{ notice() }}</p> }
      @if (error()) { <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{{ error() }}</p> }

      <div class="grid gap-6 lg:grid-cols-12">
        <div class="space-y-3 lg:col-span-5">
          @for (q of quizzes(); track q.id) {
            <div class="panel !p-4">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="font-semibold">{{ q.title }}</p>
                  <p class="mt-0.5 text-xs text-slate-500">
                    {{ q.questionCount }} Qs · Pass {{ q.passPercent }}% · {{ q.durationMinutes }}m · {{ q.courseTitle || 'Standalone' }}
                  </p>
                </div>
                <div class="flex gap-1.5">
                  <button type="button" (click)="edit(q)" class="btn-secondary !px-2 !py-1 !text-xs">Edit</button>
                  <button type="button" (click)="remove(q.id)" class="btn-danger !px-2 !py-1">Del</button>
                </div>
              </div>
            </div>
          } @empty {
            <p class="panel text-center text-xs text-slate-500">No quizzes created yet.</p>
          }
        </div>

        <form (ngSubmit)="save()" class="panel space-y-4 lg:col-span-7">
          <h2 class="text-base font-bold">{{ editingId() ? 'Edit Quiz' : 'Create Quiz' }}</h2>
          <label class="field-label">Quiz title <input type="text" [(ngModel)]="form.title" name="title" required /></label>
          <label class="field-label">Description <textarea [(ngModel)]="form.description" name="description" rows="2"></textarea></label>
          <div class="grid gap-3 sm:grid-cols-4">
            <label class="field-label">Minutes <input type="number" [(ngModel)]="form.durationMinutes" name="durationMinutes" min="0" /></label>
            <label class="field-label">Pass % <input type="number" [(ngModel)]="form.passPercent" name="passPercent" min="1" max="100" /></label>
            <label class="field-label">Max attempts <input type="number" [(ngModel)]="form.maxAttempts" name="maxAttempts" min="0" /></label>
            <label class="field-label">Pool count <input type="number" [(ngModel)]="form.questionPoolCount" name="questionPoolCount" min="1" placeholder="All" /></label>
          </div>
          <div class="grid gap-2 text-xs sm:grid-cols-3">
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.shuffle" name="shuffle" /> Shuffle</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.instantCheck" name="instantCheck" /> Instant check</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.negativeMarking" name="negativeMarking" /> Negative marking</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.partialMarking" name="partialMarking" /> Partial marking</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.allowReview" name="allowReview" /> Allow review</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.showExplanations" name="showExplanations" /> Show explanations</label>
          </div>
          <div>
            <p class="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              Linked Questions ({{ selectedQuestions().size }})
            </p>
            <div class="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              @for (item of questions(); track item.id) {
                <label class="flex items-start gap-2 text-xs">
                  <input type="checkbox" [checked]="selectedQuestions().has(item.id)" (change)="toggleQuestion(item.id)" class="mt-0.5" />
                  <span><span class="badge badge-muted mr-1">{{ item.type }}</span>{{ item.prompt }}</span>
                </label>
              } @empty {
                <p class="text-xs text-slate-500">Add questions in Question Bank first.</p>
              }
            </div>
          </div>
          <button type="submit" class="btn-primary">{{ editingId() ? 'Save quiz' : 'Create quiz' }}</button>
        </form>
      </div>
    </div>
  `,
})
export class AdminQuizzesComponent implements OnInit {
  private readonly api = inject(CourseApi);
  readonly quizzes = signal<QuizDto[]>([]);
  readonly questions = signal<QuestionDto[]>([]);
  readonly editingId = signal<number | null>(null);
  readonly selectedQuestions = signal<Set<number>>(new Set());
  readonly notice = signal('');
  readonly error = signal('');

  form = {
    title: '', description: '', status: 'published', durationMinutes: 15, passPercent: 70,
    maxAttempts: 3, questionPoolCount: null as number | null, shuffle: true, instantCheck: false,
    negativeMarking: false, partialMarking: false, allowReview: true, showExplanations: true,
  };

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadQuizzes(), this.loadQuestions()]);
  }

  async loadQuizzes(): Promise<void> {
    const res = await this.api.listQuizzes({ limit: 60 }).catch(() => ({ items: [] }));
    this.quizzes.set(res.items);
  }

  async loadQuestions(): Promise<void> {
    const res = await this.api.listQuestions({ limit: 100 }).catch(() => ({ items: [] }));
    this.questions.set(res.items);
  }

  edit(q: QuizDto): void {
    this.editingId.set(q.id);
    this.form = {
      title: q.title, description: q.description ?? '', status: q.status, durationMinutes: q.durationMinutes,
      passPercent: q.passPercent, maxAttempts: q.maxAttempts, questionPoolCount: q.questionPoolCount,
      shuffle: q.shuffle, instantCheck: q.instantCheck, negativeMarking: q.negativeMarking,
      partialMarking: q.partialMarking, allowReview: q.allowReview, showExplanations: q.showExplanations,
    };
    this.selectedQuestions.set(new Set(q.questionIds));
  }

  resetForm(): void {
    this.editingId.set(null);
    this.selectedQuestions.set(new Set());
    this.form = {
      title: '', description: '', status: 'published', durationMinutes: 15, passPercent: 70,
      maxAttempts: 3, questionPoolCount: null, shuffle: true, instantCheck: false,
      negativeMarking: false, partialMarking: false, allowReview: true, showExplanations: true,
    };
  }

  toggleQuestion(id: number): void {
    const next = new Set(this.selectedQuestions());
    if (next.has(id)) next.delete(id); else next.add(id);
    this.selectedQuestions.set(next);
  }

  async save(): Promise<void> {
    this.error.set(''); this.notice.set('');
    const payload = { ...this.form, questionIds: [...this.selectedQuestions()] };
    try {
      const id = this.editingId();
      if (id) { await this.api.updateQuiz(id, payload); this.notice.set('Quiz updated.'); }
      else { await this.api.createQuiz(payload); this.notice.set('Quiz created.'); this.resetForm(); }
      await this.loadQuizzes();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async remove(id: number): Promise<void> {
    await this.api.deleteQuiz(id);
    if (this.editingId() === id) this.resetForm();
    await this.loadQuizzes();
  }
}
