import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { QuestionDto, QuestionType } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-questions',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Course Studio · Reusable Items</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">Question Bank</h1>
        </div>
        <button type="button" (click)="resetForm()" class="btn-secondary !text-xs">+ New question</button>
      </div>

      @if (notice()) { <p class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{{ notice() }}</p> }
      @if (error()) { <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{{ error() }}</p> }

      <div class="grid gap-6 lg:grid-cols-12">
        <div class="space-y-3 lg:col-span-6">
          <select [(ngModel)]="filterType" (change)="load()" class="!w-44 !py-1.5 !text-xs">
            <option value="all">All types</option>
            <option value="single">Single choice</option>
            <option value="multiple">Multiple choice</option>
            <option value="boolean">True / False</option>
            <option value="fill_blanks">Fill in the blanks</option>
            <option value="essay">Essay</option>
          </select>
          @for (q of items(); track q.id) {
            <div class="panel !p-4">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <span class="badge badge-violet">{{ q.type }}</span>
                  <span class="ml-2 text-[11px] text-slate-500">{{ q.points }} pt · {{ q.quizCount }} quiz(zes)</span>
                  <p class="mt-1.5 text-xs font-semibold text-slate-900 dark:text-white">{{ q.prompt }}</p>
                </div>
                <div class="flex gap-1.5">
                  <button type="button" (click)="edit(q)" class="btn-secondary !px-2 !py-1 !text-xs">Edit</button>
                  <button type="button" (click)="remove(q.id)" class="btn-danger !px-2 !py-1">Del</button>
                </div>
              </div>
            </div>
          } @empty {
            <p class="panel text-center text-xs text-slate-500">No questions yet.</p>
          }
        </div>

        <form (ngSubmit)="save()" class="panel space-y-4 lg:col-span-6">
          <h2 class="text-base font-bold">{{ editingId() ? 'Edit Question' : 'Create Question' }}</h2>
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="field-label">
              Type
              <select [(ngModel)]="type" name="type">
                <option value="single">Single choice</option>
                <option value="multiple">Multiple choice</option>
                <option value="boolean">True / False</option>
                <option value="fill_blanks">Fill in the blanks</option>
                <option value="essay">Essay (manual grade)</option>
              </select>
            </label>
            <label class="field-label">Points <input type="number" [(ngModel)]="points" name="points" min="1" max="100" /></label>
          </div>
          <label class="field-label">Prompt <textarea [(ngModel)]="prompt" name="prompt" rows="3" required></textarea></label>
          @if (type === 'single' || type === 'multiple') {
            <label class="field-label">
              Options (one per line)
              <textarea [(ngModel)]="optionsText" name="optionsText" rows="4" placeholder="Option A&#10;Option B&#10;Option C"></textarea>
            </label>
          }
          @if (type !== 'essay') {
            <label class="field-label">
              Correct answer(s) (one per line — must match option text, or True / False)
              <textarea [(ngModel)]="answersText" name="answersText" rows="2" placeholder="Option A"></textarea>
            </label>
          }
          <label class="field-label">Hint (optional) <input type="text" [(ngModel)]="hint" name="hint" /></label>
          <label class="field-label">Explanation (optional) <textarea [(ngModel)]="explanation" name="explanation" rows="2"></textarea></label>
          <button type="submit" class="btn-primary">{{ editingId() ? 'Save question' : 'Add question' }}</button>
        </form>
      </div>
    </div>
  `,
})
export class AdminQuestionsComponent implements OnInit {
  private readonly api = inject(CourseApi);
  readonly items = signal<QuestionDto[]>([]);
  readonly editingId = signal<number | null>(null);
  readonly notice = signal('');
  readonly error = signal('');

  filterType = 'all';
  type: QuestionType = 'single';
  points = 1;
  prompt = '';
  optionsText = '';
  answersText = '';
  hint = '';
  explanation = '';

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    const res = await this.api.listQuestions({ type: this.filterType, limit: 100 }).catch(() => ({ items: [] }));
    this.items.set(res.items);
  }

  edit(q: QuestionDto): void {
    this.editingId.set(q.id);
    this.type = q.type;
    this.points = q.points;
    this.prompt = q.prompt;
    this.optionsText = q.options.join('\n');
    this.answersText = q.correctAnswers.map(String).join('\n');
    this.hint = q.hint ?? '';
    this.explanation = q.explanation ?? '';
  }

  resetForm(): void {
    this.editingId.set(null);
    this.type = 'single'; this.points = 1; this.prompt = '';
    this.optionsText = ''; this.answersText = ''; this.hint = ''; this.explanation = '';
  }

  async save(): Promise<void> {
    this.error.set(''); this.notice.set('');
    const payload = {
      type: this.type,
      points: this.points,
      prompt: this.prompt,
      options: this.optionsText.split('\n').map((s) => s.trim()).filter(Boolean),
      correctAnswers: this.answersText.split('\n').map((s) => s.trim()).filter(Boolean),
      hint: this.hint || null,
      explanation: this.explanation || null,
    };
    try {
      const id = this.editingId();
      if (id) { await this.api.updateQuestion(id, payload); this.notice.set('Question updated.'); }
      else { await this.api.createQuestion(payload); this.notice.set('Question added.'); this.resetForm(); }
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async remove(id: number): Promise<void> {
    this.error.set('');
    try {
      await this.api.deleteQuestion(id);
      if (this.editingId() === id) this.resetForm();
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
