import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type {
  AiStudioStatusDto,
  GeneratedLessonDto,
  GeneratedOutlineDto,
  GeneratedQuizDto,
} from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-ai-studio',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Course Studio · Strategy Pattern (Heuristic / OpenAI / Gemini)</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">AI Studio</h1>
        </div>
        @if (status(); as s) {
          <span class="badge badge-ok">Active: {{ s.activeProvider }} ({{ s.model }})</span>
        }
      </div>

      <div class="flex w-fit rounded-xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800">
        <button type="button" (click)="tab.set('outline')" class="rounded-lg px-4 py-1.5" [class]="tab() === 'outline' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">Course Outline</button>
        <button type="button" (click)="tab.set('lesson')" class="rounded-lg px-4 py-1.5" [class]="tab() === 'lesson' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">Lesson Draft</button>
        <button type="button" (click)="tab.set('quiz')" class="rounded-lg px-4 py-1.5" [class]="tab() === 'quiz' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">Quiz Generator</button>
      </div>

      @if (notice()) { <p class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{{ notice() }}</p> }
      @if (error()) { <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{{ error() }}</p> }

      @if (tab() === 'outline') {
        <form (ngSubmit)="runOutline()" class="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label class="field-label sm:col-span-2">Topic <input type="text" [(ngModel)]="outlineTopic" name="outlineTopic" required placeholder="NestJS Microservices with gRPC" /></label>
          <label class="field-label">Level
            <select [(ngModel)]="outlineLevel" name="outlineLevel">
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </label>
          <label class="field-label">Modules (2–8) <input type="number" [(ngModel)]="outlineModules" name="outlineModules" min="2" max="8" /></label>
          <div class="sm:col-span-2 lg:col-span-4">
            <button type="submit" [disabled]="busy()" class="btn-primary">{{ busy() ? 'Generating…' : 'Generate outline' }}</button>
          </div>
        </form>

        @if (outline(); as o) {
          <div class="panel space-y-4">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span class="badge badge-violet">{{ o.provider }}</span>
                <h2 class="mt-2 text-xl font-bold">{{ o.title }}</h2>
                <p class="mt-1 text-xs text-slate-600 dark:text-slate-300">{{ o.summary }}</p>
              </div>
              <button type="button" (click)="saveOutline()" [disabled]="busy()" class="btn-primary">Create Draft Course →</button>
            </div>
            <div class="grid gap-3 md:grid-cols-2">
              @for (sec of o.sections; track sec.title) {
                <div class="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <h3 class="text-xs font-bold">{{ sec.title }}</h3>
                  <ul class="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    @for (l of sec.lessons; track l.title) {
                      <li>• {{ l.title }} ({{ l.durationMinutes }}m)</li>
                    }
                  </ul>
                </div>
              }
            </div>
          </div>
        }
      }

      @if (tab() === 'lesson') {
        <form (ngSubmit)="runLesson()" class="panel grid gap-4 sm:grid-cols-3">
          <label class="field-label sm:col-span-2">Lesson title <input type="text" [(ngModel)]="lessonTitle" name="lessonTitle" required placeholder="Idempotent RabbitMQ Consumers" /></label>
          <label class="field-label">Tone
            <select [(ngModel)]="lessonTone" name="lessonTone">
              <option value="practical">Practical</option>
              <option value="concise">Concise</option>
              <option value="deep-dive">Deep dive</option>
            </select>
          </label>
          <label class="field-label sm:col-span-3">Learning objectives (optional) <input type="text" [(ngModel)]="lessonObjectives" name="lessonObjectives" /></label>
          <div><button type="submit" [disabled]="busy()" class="btn-primary">{{ busy() ? 'Drafting…' : 'Generate lesson' }}</button></div>
        </form>
        @if (lesson(); as l) {
          <div class="panel space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="font-bold">{{ l.title }} ({{ l.durationMinutes }}m)</h2>
              <button type="button" (click)="saveLesson()" class="btn-primary !text-xs">Save to Lesson Library</button>
            </div>
            <pre class="whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-xs leading-6 dark:bg-slate-950">{{ l.content }}</pre>
          </div>
        }
      }

      @if (tab() === 'quiz') {
        <form (ngSubmit)="runQuiz()" class="panel grid gap-4 sm:grid-cols-4">
          <label class="field-label sm:col-span-2">Quiz topic <input type="text" [(ngModel)]="quizTopic" name="quizTopic" required placeholder="Redis Caching Strategies" /></label>
          <label class="field-label">Questions (1–15) <input type="number" [(ngModel)]="quizCount" name="quizCount" min="1" max="15" /></label>
          <label class="field-label">Difficulty
            <select [(ngModel)]="quizDifficulty" name="quizDifficulty">
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </label>
          <div><button type="submit" [disabled]="busy()" class="btn-primary">{{ busy() ? 'Generating…' : 'Generate quiz' }}</button></div>
        </form>
        @if (quiz(); as q) {
          <div class="panel space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="font-bold">{{ q.title }} ({{ q.questions.length }} Qs)</h2>
              <button type="button" (click)="saveQuiz()" class="btn-primary !text-xs">Save to Quiz Library</button>
            </div>
            @for (item of q.questions; track item.prompt) {
              <div class="rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                <p class="font-semibold">{{ item.prompt }}</p>
                <p class="mt-1 text-emerald-700 dark:text-emerald-400">Answer: {{ item.correctAnswers.join(', ') }}</p>
              </div>
            }
          </div>
        }
      }
    </div>
  `,
})
export class AdminAiStudioComponent implements OnInit {
  private readonly api = inject(CourseApi);
  private readonly router = inject(Router);

  readonly status = signal<AiStudioStatusDto | null>(null);
  readonly tab = signal<'outline' | 'lesson' | 'quiz'>('outline');
  readonly outline = signal<GeneratedOutlineDto | null>(null);
  readonly lesson = signal<GeneratedLessonDto | null>(null);
  readonly quiz = signal<GeneratedQuizDto | null>(null);
  readonly busy = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  outlineTopic = ''; outlineLevel = 'beginner'; outlineModules = 4;
  lessonTitle = ''; lessonTone = 'practical'; lessonObjectives = '';
  quizTopic = ''; quizCount = 5; quizDifficulty = 'intermediate';

  async ngOnInit(): Promise<void> {
    this.status.set(await this.api.aiStatus().catch(() => null));
  }

  async runOutline(): Promise<void> {
    this.busy.set(true); this.error.set(''); this.notice.set('');
    try {
      this.outline.set(await this.api.generateOutline({ topic: this.outlineTopic, level: this.outlineLevel, modules: this.outlineModules }));
    } catch (err) { this.error.set(extractApiError(err)); }
    finally { this.busy.set(false); }
  }

  async saveOutline(): Promise<void> {
    const o = this.outline();
    if (!o) return;
    this.busy.set(true);
    try {
      const res = await this.api.createCourseFromOutline(o);
      await this.router.navigate(['/admin/courses', res.course.id]);
    } catch (err) { this.error.set(extractApiError(err)); }
    finally { this.busy.set(false); }
  }

  async runLesson(): Promise<void> {
    this.busy.set(true); this.error.set(''); this.notice.set('');
    try {
      this.lesson.set(await this.api.generateLesson({ title: this.lessonTitle, tone: this.lessonTone, objectives: this.lessonObjectives || undefined }));
    } catch (err) { this.error.set(extractApiError(err)); }
    finally { this.busy.set(false); }
  }

  async saveLesson(): Promise<void> {
    const l = this.lesson();
    if (!l) return;
    await this.api.saveGeneratedLesson({ title: l.title, content: l.content, durationMinutes: l.durationMinutes });
    this.notice.set(`Saved "${l.title}" to Lesson Library.`);
  }

  async runQuiz(): Promise<void> {
    this.busy.set(true); this.error.set(''); this.notice.set('');
    try {
      this.quiz.set(await this.api.generateQuiz({ topic: this.quizTopic, count: this.quizCount, difficulty: this.quizDifficulty }));
    } catch (err) { this.error.set(extractApiError(err)); }
    finally { this.busy.set(false); }
  }

  async saveQuiz(): Promise<void> {
    const q = this.quiz();
    if (!q) return;
    await this.api.saveGeneratedQuiz(q);
    this.notice.set(`Saved "${q.title}" and its reusable questions to Quiz Library.`);
  }
}
