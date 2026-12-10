import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type {
  ContentCollectionDto,
  CourseSummaryDto,
  LessonDto,
  QuestionDto,
  QuizDto,
} from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-content-bank',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Course Studio · Non-Destructive Reuse</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">Content Bank</h1>
        <p class="mt-1 text-sm text-slate-500">Group reusable lessons, quizzes, and questions into collections and deploy clones into any course.</p>
      </div>

      @if (notice()) { <p class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{{ notice() }}</p> }
      @if (error()) { <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{{ error() }}</p> }

      <form (ngSubmit)="createCollection()" class="panel grid gap-3 sm:grid-cols-12">
        <input type="text" [(ngModel)]="newName" name="newName" required placeholder="Collection name…" class="sm:col-span-4" />
        <input type="text" [(ngModel)]="newDesc" name="newDesc" placeholder="Description (optional)" class="sm:col-span-6" />
        <button type="submit" class="btn-primary sm:col-span-2">Create</button>
      </form>

      @for (col of collections(); track col.id) {
        <div class="panel space-y-4">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 class="text-base font-bold">{{ col.name }}</h2>
              @if (col.description) { <p class="text-xs text-slate-500">{{ col.description }}</p> }
            </div>
            <button type="button" (click)="deleteCollection(col.id)" class="btn-danger">Delete collection</button>
          </div>

          <ul class="divide-y divide-slate-100 rounded-xl border border-slate-200 text-xs dark:divide-slate-800 dark:border-slate-800">
            @for (it of col.items; track it.id) {
              <li class="flex items-center justify-between gap-2 px-4 py-2">
                <span>
                  <span class="badge badge-violet mr-2">{{ it.itemType }}</span>
                  <span class="font-medium">{{ it.label }}</span>
                  <span class="ml-2 text-slate-500">{{ it.meta }}</span>
                </span>
                <button type="button" (click)="removeItem(col.id, it.id)" class="text-rose-600 hover:underline">Remove</button>
              </li>
            } @empty {
              <li class="px-4 py-3 text-slate-500">Empty collection. Add items below.</li>
            }
          </ul>

          <div class="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-slate-800">
            <div class="flex gap-2">
              <select [(ngModel)]="addType[col.id]" class="!w-28 !py-1.5 !text-xs">
                <option value="lesson">Lesson</option>
                <option value="quiz">Quiz</option>
                <option value="question">Question</option>
              </select>
              <select [(ngModel)]="addId[col.id]" class="flex-1 !py-1.5 !text-xs">
                <option [ngValue]="0">Pick item…</option>
                @if ((addType[col.id] || 'lesson') === 'lesson') {
                  @for (l of lessons(); track l.id) { <option [ngValue]="l.id">{{ l.title }}</option> }
                } @else if (addType[col.id] === 'quiz') {
                  @for (q of quizzes(); track q.id) { <option [ngValue]="q.id">{{ q.title }}</option> }
                } @else {
                  @for (qn of questions(); track qn.id) { <option [ngValue]="qn.id">{{ qn.prompt.slice(0, 70) }}</option> }
                }
              </select>
              <button type="button" (click)="addItem(col.id)" class="btn-secondary !py-1.5 !text-xs">Add</button>
            </div>

            <div class="flex gap-2">
              <select [(ngModel)]="deployCourseId[col.id]" class="flex-1 !py-1.5 !text-xs">
                <option [ngValue]="0">Deploy to course…</option>
                @for (c of courses(); track c.id) { <option [ngValue]="c.id">{{ c.title }}</option> }
              </select>
              <button type="button" (click)="deploy(col.id)" class="btn-primary !py-1.5 !text-xs">Deploy</button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class AdminContentBankComponent implements OnInit {
  private readonly api = inject(CourseApi);
  readonly collections = signal<ContentCollectionDto[]>([]);
  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly lessons = signal<LessonDto[]>([]);
  readonly quizzes = signal<QuizDto[]>([]);
  readonly questions = signal<QuestionDto[]>([]);
  readonly notice = signal('');
  readonly error = signal('');

  newName = '';
  newDesc = '';
  addType: Record<number, 'lesson' | 'quiz' | 'question'> = {};
  addId: Record<number, number> = {};
  deployCourseId: Record<number, number> = {};

  async ngOnInit(): Promise<void> {
    await Promise.all([this.load(), this.loadPickers()]);
  }

  async load(): Promise<void> {
    const res = await this.api.listCollections().catch(() => ({ collections: [] }));
    this.collections.set(res.collections);
    for (const c of res.collections) {
      this.addType[c.id] ??= 'lesson';
      this.addId[c.id] ??= 0;
      this.deployCourseId[c.id] ??= 0;
    }
  }

  async loadPickers(): Promise<void> {
    const [courses, lessons, quizzes, questions] = await Promise.all([
      this.api.listAdminCourses({ limit: 100 }).catch(() => ({ items: [] })),
      this.api.listLessons({ limit: 100 }).catch(() => ({ items: [] })),
      this.api.listQuizzes({ limit: 100 }).catch(() => ({ items: [] })),
      this.api.listQuestions({ limit: 100 }).catch(() => ({ items: [] })),
    ]);
    this.courses.set(courses.items);
    this.lessons.set(lessons.items);
    this.quizzes.set(quizzes.items);
    this.questions.set(questions.items);
  }

  async createCollection(): Promise<void> {
    this.error.set(''); this.notice.set('');
    try {
      await this.api.createCollection({ name: this.newName, description: this.newDesc || undefined });
      this.newName = ''; this.newDesc = '';
      this.notice.set('Collection created.');
      await this.load();
    } catch (err) { this.error.set(extractApiError(err)); }
  }

  async addItem(colId: number): Promise<void> {
    const itemId = Number(this.addId[colId] || 0);
    if (!itemId) return;
    await this.api.addCollectionItem(colId, this.addType[colId] || 'lesson', itemId);
    this.addId[colId] = 0;
    await this.load();
  }

  async removeItem(colId: number, itemId: number): Promise<void> {
    await this.api.removeCollectionItem(colId, itemId);
    await this.load();
  }

  async deploy(colId: number): Promise<void> {
    const courseId = Number(this.deployCourseId[colId] || 0);
    if (!courseId) return;
    this.error.set(''); this.notice.set('');
    try {
      const res = await this.api.deployCollection(colId, { courseId });
      this.notice.set(res.message);
    } catch (err) { this.error.set(extractApiError(err)); }
  }

  async deleteCollection(colId: number): Promise<void> {
    const res = await this.api.deleteCollection(colId);
    this.notice.set(res.message);
    await this.load();
  }
}
