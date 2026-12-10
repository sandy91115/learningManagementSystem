import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type {
  CourseDetailDto,
  CourseFaqItem,
  LessonDto,
  QuizDto,
  TaxonomyItemDto,
} from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';
import { LearningApi } from '../../core/services/learning.api';

@Component({
  selector: 'app-admin-course-editor',
  imports: [FormsModule, RouterLink, DatePipe],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <a routerLink="/admin/courses" class="text-xs font-semibold text-violet-600 hover:underline">← All courses</a>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            {{ courseId() ? 'Edit Course & Curriculum' : 'Create Course' }}
          </h1>
        </div>
        @if (courseId()) {
          <div class="flex rounded-xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800">
            <button type="button" (click)="tab.set('details')" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'details' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
              Settings & Meta
            </button>
            <button type="button" (click)="tab.set('curriculum')" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'curriculum' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
              Curriculum ({{ course()?.sections?.length ?? 0 }})
            </button>
            <button type="button" (click)="openDeliveryTab()" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'delivery' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
              Delivery
            </button>
          </div>
        }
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

      @if (tab() === 'details') {
        <form (ngSubmit)="saveCourse()" class="space-y-6">
          <div class="panel grid gap-4 sm:grid-cols-2">
            <label class="field-label sm:col-span-2">
              Course title
              <input type="text" [(ngModel)]="form.title" name="title" required minlength="3" />
            </label>
            <label class="field-label">
              Slug (optional — auto-generated if empty)
              <input type="text" [(ngModel)]="form.slug" name="slug" />
            </label>
            <label class="field-label">
              Status
              <select [(ngModel)]="form.status" name="status">
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="archived">Archived</option>
              </select>
            </label>
            <label class="field-label sm:col-span-2">
              Short summary
              <textarea [(ngModel)]="form.summary" name="summary" rows="2" required></textarea>
            </label>
            <label class="field-label sm:col-span-2">
              Full description
              <textarea [(ngModel)]="form.description" name="description" rows="5"></textarea>
            </label>
            <label class="field-label">
              Level
              <select [(ngModel)]="form.level" name="level">
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </label>
            <label class="field-label">
              Language
              <input type="text" [(ngModel)]="form.language" name="language" />
            </label>
            <label class="field-label">
              Price (in paise — e.g. 199900 = ₹1,999, 0 = Free)
              <input type="number" [(ngModel)]="form.price" name="price" min="0" />
            </label>
            <label class="field-label">
              Sale price (optional, in paise)
              <input type="number" [(ngModel)]="form.salePrice" name="salePrice" min="0" />
            </label>
            <label class="field-label">
              Passing grade (%)
              <input type="number" [(ngModel)]="form.passingGrade" name="passingGrade" min="1" max="100" />
            </label>
            <label class="field-label">
              Access window (days, blank = lifetime)
              <input type="number" [(ngModel)]="form.accessDays" name="accessDays" min="1" />
            </label>
            <label class="field-label">
              Duration value
              <input type="number" [(ngModel)]="form.durationValue" name="durationValue" min="0" />
            </label>
            <label class="field-label">
              Duration unit
              <select [(ngModel)]="form.durationUnit" name="durationUnit">
                <option value="hour">Hours</option>
                <option value="day">Days</option>
                <option value="week">Weeks</option>
                <option value="month">Months</option>
              </select>
            </label>
            <label class="field-label">
              Retake limit (0 = none)
              <input type="number" [(ngModel)]="form.retakeLimit" name="retakeLimit" min="0" />
            </label>
            <label class="field-label">
              Capacity (blank = unlimited)
              <input type="number" [(ngModel)]="form.capacity" name="capacity" min="1" />
            </label>
            <div class="sm:col-span-2 grid gap-2.5 pt-2 text-xs sm:grid-cols-3">
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.featured" name="featured" /> Featured course</label>
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.certificateEnabled" name="certificateEnabled" /> Certificate enabled</label>
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.sequential" name="sequential" /> Sequential progression</label>
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.blockContentAfterExpiry" name="blockContentAfterExpiry" /> Block after expiry</label>
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.allowFinishButton" name="allowFinishButton" /> Allow finish button</label>
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.allowComments" name="allowComments" /> Allow Q&A discussions</label>
            </div>
          </div>

          <div class="panel grid gap-4 sm:grid-cols-2">
            <div>
              <p class="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Categories</p>
              <div class="flex flex-wrap gap-2">
                @for (cat of categories(); track cat.id) {
                  <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">
                    <input type="checkbox" [checked]="selectedCategories().has(cat.id)" (change)="toggleId(selectedCategories, cat.id)" />
                    {{ cat.name }}
                  </label>
                }
              </div>
            </div>
            <div>
              <p class="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-300">Tags</p>
              <div class="flex flex-wrap gap-2">
                @for (t of tags(); track t.id) {
                  <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">
                    <input type="checkbox" [checked]="selectedTags().has(t.id)" (change)="toggleId(selectedTags, t.id)" />
                    #{{ t.name }}
                  </label>
                }
              </div>
            </div>
            <label class="field-label">
              Requirements
              <textarea [(ngModel)]="form.requirements" name="requirements" rows="3"></textarea>
            </label>
            <label class="field-label">
              Key features
              <textarea [(ngModel)]="form.keyFeatures" name="keyFeatures" rows="3"></textarea>
            </label>
            <label class="field-label sm:col-span-2">
              Target audience
              <textarea [(ngModel)]="form.targetAudience" name="targetAudience" rows="2"></textarea>
            </label>
          </div>

          <div class="panel space-y-3">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-bold">FAQs</h2>
              <button type="button" (click)="addFaq()" class="btn-secondary !py-1 !text-xs">+ Add FAQ</button>
            </div>
            @for (faq of faqs; track $index) {
              <div class="grid gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <input type="text" [(ngModel)]="faq.question" [name]="'fq_' + $index" placeholder="Question" />
                <textarea [(ngModel)]="faq.answer" [name]="'fa_' + $index" rows="2" placeholder="Answer"></textarea>
                <button type="button" (click)="faqs.splice($index, 1)" class="btn-danger w-fit">Remove</button>
              </div>
            }
          </div>

          <button type="submit" [disabled]="saving()" class="btn-primary">
            {{ saving() ? 'Saving…' : courseId() ? 'Save course settings' : 'Create course & open builder' }}
          </button>
        </form>
      }

      @if (tab() === 'curriculum' && course(); as c) {
        <div class="space-y-5">
          <form (ngSubmit)="addSection()" class="panel flex flex-wrap gap-2.5">
            <input type="text" [(ngModel)]="newSectionTitle" name="newSectionTitle" placeholder="New section title (e.g. Module 1: Foundations)" required class="min-w-64 flex-1" />
            <button type="submit" class="btn-primary">+ Add section</button>
          </form>

          @for (sec of c.sections; track sec.id) {
            <div class="panel space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ sec.title }}</h2>
                <button type="button" (click)="removeSection(sec.id)" class="btn-danger">Delete section</button>
              </div>

              <ul class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                @for (l of sec.lessons; track l.id) {
                  <li class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                    <div>
                      <span class="font-semibold">{{ l.title }}</span>
                      <span class="ml-2 text-slate-500">{{ l.durationMinutes }}m · {{ l.status }}</span>
                      @if (l.isPreview) { <span class="badge badge-ok ml-1.5">Preview</span> }
                    </div>
                    <button type="button" (click)="removeLesson(sec.id, l.id)" class="btn-danger">Delete</button>
                  </li>
                } @empty {
                  <li class="px-4 py-3 text-xs text-slate-500">No lessons in this section yet.</li>
                }
              </ul>

              <div class="grid gap-2 pt-1 sm:grid-cols-12">
                <input
                  type="text"
                  [ngModel]="lessonDraftTitle[sec.id] || ''"
                  (ngModelChange)="lessonDraftTitle[sec.id] = $event"
                  placeholder="Quick add lesson title…"
                  class="!py-1.5 !text-xs sm:col-span-5"
                />
                <label class="flex items-center gap-1.5 text-xs sm:col-span-2">
                  <input
                    type="checkbox"
                    [ngModel]="lessonDraftPreview[sec.id] || false"
                    (ngModelChange)="lessonDraftPreview[sec.id] = $event"
                  />
                  Preview
                </label>
                <button type="button" (click)="addQuickLesson(sec.id)" class="btn-primary !py-1.5 !text-xs sm:col-span-2">
                  + Lesson
                </button>
                @if (standaloneLessons().length > 0) {
                  <select
                    (change)="attachStandaloneLesson(sec.id, $event)"
                    class="!py-1.5 !text-xs sm:col-span-3"
                  >
                    <option value="">Attach from library…</option>
                    @for (sl of standaloneLessons(); track sl.id) {
                      <option [value]="sl.id">{{ sl.title }}</option>
                    }
                  </select>
                }
              </div>
            </div>
          }

          <div class="panel space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-base font-bold text-slate-900 dark:text-white">Attached Quizzes</h2>
              @if (standaloneQuizzes().length > 0) {
                <select (change)="attachStandaloneQuiz($event)" class="!w-64 !py-1.5 !text-xs">
                  <option value="">Attach quiz from library…</option>
                  @for (sq of standaloneQuizzes(); track sq.id) {
                    <option [value]="sq.id">{{ sq.title }}</option>
                  }
                </select>
              }
            </div>
            @for (q of c.quizzes; track q.id) {
              <div class="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 text-xs dark:border-slate-800">
                <span><strong>{{ q.title }}</strong> · {{ q.questionCount }} Qs · Pass {{ q.passPercent }}%</span>
                <button type="button" (click)="removeQuiz(q.id)" class="btn-danger">Delete</button>
              </div>
            } @empty {
              <p class="text-xs text-slate-500">No quizzes attached yet. Create one in Quiz Library and attach it here.</p>
            }
          </div>
        </div>
      }

      @if (tab() === 'delivery' && course(); as c) {
        <div class="space-y-6">
          <!-- Live Sessions -->
          <section class="panel space-y-4">
            <div>
              <h2 class="text-base font-bold text-slate-900 dark:text-white">Live Sessions</h2>
              <p class="text-xs text-slate-500">Choose Jitsi with a blank join URL to auto-generate a room link, or paste a Zoom / Google Meet URL.</p>
            </div>
            <form (ngSubmit)="addLiveSession()" class="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-6 dark:border-slate-800">
              <label class="field-label sm:col-span-3">
                Session title
                <input type="text" [(ngModel)]="liveDraft.title" name="liveTitle" required placeholder="e.g. Week 1 Live Q&A" />
              </label>
              <label class="field-label sm:col-span-1">
                Provider
                <select [(ngModel)]="liveDraft.provider" name="liveProvider">
                  <option value="jitsi">Jitsi (auto)</option>
                  <option value="zoom">Zoom</option>
                  <option value="google_meet">Google Meet</option>
                  <option value="manual">Manual</option>
                </select>
              </label>
              <label class="field-label sm:col-span-2">
                Starts at
                <input type="datetime-local" [(ngModel)]="liveDraft.startsAt" name="liveStartsAt" required />
              </label>
              <label class="field-label sm:col-span-4">
                Join URL (optional for Jitsi)
                <input type="url" [(ngModel)]="liveDraft.joinUrl" name="liveJoinUrl" placeholder="https://…" />
              </label>
              <label class="field-label sm:col-span-1">
                Minutes
                <input type="number" [(ngModel)]="liveDraft.durationMinutes" name="liveDuration" min="15" max="480" />
              </label>
              <div class="flex items-end sm:col-span-1">
                <button type="submit" class="btn-primary w-full !py-2 !text-xs">+ Schedule</button>
              </div>
            </form>
            <div class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              @for (s of liveSessions(); track s.id) {
                <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                  <div>
                    <span class="font-semibold text-slate-900 dark:text-white">{{ s.title }}</span>
                    <span class="badge badge-muted ml-2">{{ s.provider }}</span>
                    <p class="mt-0.5 text-[11px] text-slate-500">
                      {{ s.startsAt | date: 'medium' }} · {{ s.durationMinutes }} min ·
                      <a [href]="s.joinUrl" target="_blank" rel="noopener" class="text-violet-600 hover:underline">Join link ↗</a>
                    </p>
                  </div>
                  <button type="button" (click)="removeLiveSession(s.id)" class="btn-danger">Delete</button>
                </div>
              } @empty {
                <p class="px-4 py-3 text-xs text-slate-500">No live sessions scheduled yet.</p>
              }
            </div>
          </section>

          <!-- Announcements -->
          <section class="panel space-y-4">
            <h2 class="text-base font-bold text-slate-900 dark:text-white">Course Announcements</h2>
            <form (ngSubmit)="addAnnouncement()" class="grid gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <input type="text" [(ngModel)]="announcementDraft.title" name="annTitle" required placeholder="Announcement title…" />
              <textarea [(ngModel)]="announcementDraft.body" name="annBody" rows="2" required placeholder="Share cohort updates, links, or schedule changes…"></textarea>
              <button type="submit" class="btn-primary w-fit !py-2 !text-xs">+ Post announcement</button>
            </form>
            <div class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              @for (ann of announcements(); track ann.id) {
                <div class="flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-xs">
                  <div>
                    <p class="font-semibold text-slate-900 dark:text-white">{{ ann.title }}</p>
                    <p class="mt-1 whitespace-pre-wrap text-slate-600 dark:text-slate-300">{{ ann.body }}</p>
                  </div>
                  <button type="button" (click)="removeAnnouncement(ann.id)" class="btn-danger">Delete</button>
                </div>
              } @empty {
                <p class="px-4 py-3 text-xs text-slate-500">No announcements posted yet.</p>
              }
            </div>
          </section>

          <!-- Assignments -->
          <section class="panel space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-base font-bold text-slate-900 dark:text-white">Course Assignments ({{ courseAssignments().length }})</h2>
              <a [routerLink]="['/admin/assignments']" [queryParams]="{ courseId: c.id }" class="btn-secondary !py-1.5 !text-xs">
                Open Assignment Grading ↗
              </a>
            </div>
            <form (ngSubmit)="addQuickAssignment()" class="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-6 dark:border-slate-800">
              <input type="text" [(ngModel)]="assignmentDraft.title" name="asgTitle" required placeholder="Quick assignment title…" class="sm:col-span-4" />
              <input type="datetime-local" [(ngModel)]="assignmentDraft.dueAt" name="asgDue" class="sm:col-span-2" />
              <textarea [(ngModel)]="assignmentDraft.instructions" name="asgInst" rows="2" required placeholder="Instructions…" class="sm:col-span-5"></textarea>
              <div class="flex items-end sm:col-span-1">
                <button type="submit" class="btn-primary w-full !py-2 !text-xs">+ Add</button>
              </div>
            </form>
            <div class="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              @for (a of courseAssignments(); track a.id) {
                <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                  <span>
                    <strong>{{ a.title }}</strong> · Pass {{ a.passPercent }}% · {{ a.submissionCount }} submission(s)
                    @if (a.dueAt) { · Due {{ a.dueAt | date: 'mediumDate' }} }
                  </span>
                  <button type="button" (click)="removeQuickAssignment(a.id)" [disabled]="a.submissionCount > 0" class="btn-danger">Delete</button>
                </div>
              } @empty {
                <p class="px-4 py-3 text-xs text-slate-500">No assignments yet.</p>
              }
            </div>
          </section>
        </div>
      }
    </div>
  `,
})
export class AdminCourseEditorComponent implements OnInit {
  private readonly api = inject(CourseApi);
  private readonly learning = inject(LearningApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly courseId = signal<number | null>(null);
  readonly course = signal<CourseDetailDto | null>(null);
  readonly tab = signal<'details' | 'curriculum' | 'delivery'>('details');
  readonly liveSessions = signal<any[]>([]);
  readonly announcements = signal<any[]>([]);
  readonly courseAssignments = signal<any[]>([]);
  readonly categories = signal<TaxonomyItemDto[]>([]);
  readonly tags = signal<TaxonomyItemDto[]>([]);
  readonly selectedCategories = signal<Set<number>>(new Set());
  readonly selectedTags = signal<Set<number>>(new Set());
  readonly standaloneLessons = signal<LessonDto[]>([]);
  readonly standaloneQuizzes = signal<QuizDto[]>([]);
  readonly saving = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  faqs: CourseFaqItem[] = [];
  newSectionTitle = '';
  lessonDraftTitle: Record<number, string> = {};
  lessonDraftPreview: Record<number, boolean> = {};
  liveDraft = { title: '', provider: 'jitsi', startsAt: '', joinUrl: '', durationMinutes: 60 };
  announcementDraft = { title: '', body: '' };
  assignmentDraft = { title: '', instructions: '', dueAt: '' };

  form = {
    title: '',
    slug: '',
    summary: '',
    description: '',
    level: 'beginner',
    language: 'English',
    status: 'draft',
    price: 0,
    salePrice: null as number | null,
    featured: false,
    certificateEnabled: true,
    sequential: false,
    accessDays: null as number | null,
    capacity: null as number | null,
    durationValue: 0,
    durationUnit: 'week',
    blockContentAfterExpiry: false,
    retakeLimit: 0,
    allowFinishButton: true,
    passingGrade: 70,
    allowComments: true,
    requirements: '',
    targetAudience: '',
    keyFeatures: '',
  };

  async ngOnInit(): Promise<void> {
    const rawId = this.route.snapshot.paramMap.get('id');
    const [cats, tags] = await Promise.all([
      this.api.listPublicTaxonomy('categories').catch(() => ({ items: [] })),
      this.api.listPublicTaxonomy('tags').catch(() => ({ items: [] })),
    ]);
    this.categories.set(cats.items);
    this.tags.set(tags.items);

    if (rawId && /^\d+$/.test(rawId)) {
      this.courseId.set(Number(rawId));
      await this.loadCourse(Number(rawId));
    }
  }

  async loadCourse(id: number): Promise<void> {
    try {
      const [res, sLessons, sQuizzes] = await Promise.all([
        this.api.getAdminCourse(id),
        this.api.listLessons({ scope: 'standalone', limit: 100 }).catch(() => ({ items: [] })),
        this.api.listQuizzes({ scope: 'standalone', limit: 100 }).catch(() => ({ items: [] })),
      ]);
      const c = res.course;
      this.course.set(c);
      this.standaloneLessons.set(sLessons.items);
      this.standaloneQuizzes.set(sQuizzes.items);
      this.form = {
        title: c.title,
        slug: c.slug,
        summary: c.summary,
        description: c.description ?? '',
        level: c.level,
        language: c.language,
        status: c.status,
        price: c.price,
        salePrice: c.salePrice,
        featured: c.featured,
        certificateEnabled: c.certificateEnabled,
        sequential: c.sequential,
        accessDays: c.accessDays,
        capacity: c.capacity,
        durationValue: c.durationValue,
        durationUnit: c.durationUnit,
        blockContentAfterExpiry: c.blockContentAfterExpiry,
        retakeLimit: c.retakeLimit,
        allowFinishButton: c.allowFinishButton,
        passingGrade: c.passingGrade,
        allowComments: c.allowComments,
        requirements: c.requirements ?? '',
        targetAudience: c.targetAudience ?? '',
        keyFeatures: c.keyFeatures ?? '',
      };
      this.selectedCategories.set(new Set(c.categories.map((x) => x.id)));
      this.selectedTags.set(new Set(c.tags.map((x) => x.id)));
      this.faqs = c.faqs.map((f) => ({ ...f }));
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load course.'));
    }
  }

  toggleId(sig: { (): Set<number>; set(v: Set<number>): void }, id: number): void {
    const next = new Set(sig());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    sig.set(next);
  }

  addFaq(): void {
    this.faqs.push({ question: '', answer: '' });
  }

  async saveCourse(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    const payload = {
      ...this.form,
      salePrice: this.form.salePrice === null || String(this.form.salePrice) === '' ? null : Number(this.form.salePrice),
      accessDays: this.form.accessDays ? Number(this.form.accessDays) : null,
      capacity: this.form.capacity ? Number(this.form.capacity) : null,
      categoryIds: [...this.selectedCategories()],
      tagIds: [...this.selectedTags()],
      faqs: this.faqs.filter((f) => f.question.trim() && f.answer.trim()),
    };

    try {
      const id = this.courseId();
      if (id) {
        await this.api.updateCourse(id, payload);
        this.notice.set('Course settings saved.');
        await this.loadCourse(id);
      } else {
        const res = await this.api.createCourse(payload);
        this.courseId.set(res.course.id);
        this.tab.set('curriculum');
        await this.router.navigate(['/admin/courses', res.course.id]);
        await this.loadCourse(res.course.id);
      }
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.saving.set(false);
    }
  }

  async addSection(): Promise<void> {
    const id = this.courseId();
    if (!id || !this.newSectionTitle.trim()) return;
    try {
      await this.api.createSection(id, this.newSectionTitle.trim());
      this.newSectionTitle = '';
      await this.loadCourse(id);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async removeSection(sectionId: number): Promise<void> {
    const id = this.courseId();
    if (!id) return;
    await this.api.deleteSection(id, sectionId);
    await this.loadCourse(id);
  }

  async addQuickLesson(sectionId: number): Promise<void> {
    const id = this.courseId();
    const title = (this.lessonDraftTitle[sectionId] ?? '').trim();
    if (!id || !title) return;
    try {
      await this.api.createCourseLesson(id, sectionId, {
        title,
        isPreview: Boolean(this.lessonDraftPreview[sectionId]),
        status: 'published',
      });
      this.lessonDraftTitle[sectionId] = '';
      this.lessonDraftPreview[sectionId] = false;
      await this.loadCourse(id);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async removeLesson(sectionId: number, lessonId: number): Promise<void> {
    const id = this.courseId();
    if (!id) return;
    await this.api.deleteCourseLesson(id, sectionId, lessonId);
    await this.loadCourse(id);
  }

  async attachStandaloneLesson(sectionId: number, event: Event): Promise<void> {
    const id = this.courseId();
    const select = event.target as HTMLSelectElement;
    const lessonId = Number(select.value);
    select.value = '';
    if (!id || !lessonId) return;
    await this.api.attachLesson(id, sectionId, lessonId);
    await this.loadCourse(id);
  }

  async attachStandaloneQuiz(event: Event): Promise<void> {
    const id = this.courseId();
    const select = event.target as HTMLSelectElement;
    const quizId = Number(select.value);
    select.value = '';
    if (!id || !quizId) return;
    await this.api.attachQuiz(id, quizId);
    await this.loadCourse(id);
  }

  async removeQuiz(quizId: number): Promise<void> {
    const id = this.courseId();
    if (!id) return;
    await this.api.deleteCourseQuiz(id, quizId);
    await this.loadCourse(id);
  }

  async openDeliveryTab(): Promise<void> {
    this.tab.set('delivery');
    const id = this.courseId();
    if (id) await this.loadDelivery(id);
  }

  async loadDelivery(courseId: number): Promise<void> {
    const [sessions, anns, asgs] = await Promise.all([
      this.learning.listLiveSessions(courseId).catch(() => ({ items: [] })),
      this.learning.listAnnouncements(courseId).catch(() => ({ items: [] })),
      this.learning.listCourseAssignments(courseId).catch(() => ({ items: [] })),
    ]);
    this.liveSessions.set(sessions.items);
    this.announcements.set(anns.items);
    this.courseAssignments.set(asgs.items);
  }

  async addLiveSession(): Promise<void> {
    const id = this.courseId();
    if (!id || !this.liveDraft.title.trim() || !this.liveDraft.startsAt) return;
    this.error.set('');
    this.notice.set('');
    try {
      await this.learning.createLiveSession(id, {
        title: this.liveDraft.title.trim(),
        provider: this.liveDraft.provider,
        startsAt: new Date(this.liveDraft.startsAt).toISOString(),
        joinUrl: this.liveDraft.joinUrl.trim() || undefined,
        durationMinutes: Number(this.liveDraft.durationMinutes) || 60,
      });
      this.liveDraft = { title: '', provider: 'jitsi', startsAt: '', joinUrl: '', durationMinutes: 60 };
      this.notice.set('Live session scheduled.');
      await this.loadDelivery(id);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to schedule live session.'));
    }
  }

  async removeLiveSession(sessionId: number): Promise<void> {
    const id = this.courseId();
    if (!id) return;
    try {
      await this.learning.deleteLiveSession(id, sessionId);
      await this.loadDelivery(id);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async addAnnouncement(): Promise<void> {
    const id = this.courseId();
    if (!id || !this.announcementDraft.title.trim() || !this.announcementDraft.body.trim()) return;
    this.error.set('');
    this.notice.set('');
    try {
      await this.learning.createAnnouncement(id, {
        title: this.announcementDraft.title.trim(),
        body: this.announcementDraft.body.trim(),
      });
      this.announcementDraft = { title: '', body: '' };
      this.notice.set('Announcement posted.');
      await this.loadDelivery(id);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to post announcement.'));
    }
  }

  async removeAnnouncement(announcementId: number): Promise<void> {
    const id = this.courseId();
    if (!id) return;
    try {
      await this.learning.deleteAnnouncement(id, announcementId);
      await this.loadDelivery(id);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async addQuickAssignment(): Promise<void> {
    const id = this.courseId();
    if (!id || !this.assignmentDraft.title.trim() || !this.assignmentDraft.instructions.trim()) return;
    this.error.set('');
    this.notice.set('');
    try {
      await this.learning.createAssignment(id, {
        title: this.assignmentDraft.title.trim(),
        instructions: this.assignmentDraft.instructions.trim(),
        dueAt: this.assignmentDraft.dueAt ? new Date(this.assignmentDraft.dueAt).toISOString() : null,
      });
      this.assignmentDraft = { title: '', instructions: '', dueAt: '' };
      this.notice.set('Assignment added.');
      await this.loadDelivery(id);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to add assignment.'));
    }
  }

  async removeQuickAssignment(assignmentId: number): Promise<void> {
    const id = this.courseId();
    if (!id) return;
    try {
      await this.learning.deleteAssignment(id, assignmentId);
      await this.loadDelivery(id);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
