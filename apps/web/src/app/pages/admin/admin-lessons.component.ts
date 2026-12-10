import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { LessonDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-lessons',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Course Studio · Reusable Library</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">Lesson Library</h1>
        </div>
        <button type="button" (click)="resetForm()" class="btn-secondary !text-xs">+ New standalone lesson</button>
      </div>

      @if (notice()) { <p class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{{ notice() }}</p> }
      @if (error()) { <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{{ error() }}</p> }

      <div class="grid gap-6 lg:grid-cols-12">
        <div class="space-y-3 lg:col-span-5">
          <div class="flex gap-2">
            <input type="search" [(ngModel)]="search" (ngModelChange)="load()" placeholder="Search…" class="!py-1.5 !text-xs" />
            <select [(ngModel)]="scope" (change)="load()" class="!w-36 !py-1.5 !text-xs">
              <option value="all">All</option>
              <option value="standalone">Standalone</option>
              <option value="assigned">Assigned</option>
            </select>
          </div>
          @for (l of items(); track l.id) {
            <div class="panel !p-4">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <p class="font-semibold text-slate-900 dark:text-white">{{ l.title }}</p>
                  <p class="mt-0.5 text-xs text-slate-500">
                    {{ l.durationMinutes }}m · {{ l.status }} · {{ l.courseTitle ? l.courseTitle : 'Standalone' }}
                  </p>
                </div>
                <div class="flex gap-1.5">
                  <button type="button" (click)="edit(l)" class="btn-secondary !px-2 !py-1 !text-xs">Edit</button>
                  <button type="button" (click)="remove(l.id)" class="btn-danger !px-2 !py-1">Del</button>
                </div>
              </div>
            </div>
          } @empty {
            <p class="panel text-center text-xs text-slate-500">No lessons found.</p>
          }
        </div>

        <form (ngSubmit)="save()" class="panel space-y-4 lg:col-span-7">
          <h2 class="text-base font-bold">{{ editingId() ? 'Edit Lesson' : 'Create Standalone Lesson' }}</h2>
          <label class="field-label">Title <input type="text" [(ngModel)]="form.title" name="title" required /></label>
          <div class="grid gap-3 sm:grid-cols-3">
            <label class="field-label">Duration (min) <input type="number" [(ngModel)]="form.durationMinutes" name="durationMinutes" min="1" /></label>
            <label class="field-label">Drip days <input type="number" [(ngModel)]="form.dripDays" name="dripDays" min="0" /></label>
            <label class="field-label">
              Status
              <select [(ngModel)]="form.status" name="status">
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </label>
          </div>
          <label class="field-label">Video URL (optional) <input type="url" [(ngModel)]="form.videoUrl" name="videoUrl" placeholder="https://…" /></label>
          <label class="field-label">Lesson markdown content <textarea [(ngModel)]="form.content" name="content" rows="8"></textarea></label>
          <label class="flex items-center gap-2 text-xs">
            <input type="checkbox" [(ngModel)]="form.isPreview" name="isPreview" />
            Allow free preview on public course page
          </label>
          <div class="flex gap-2">
            <button type="submit" class="btn-primary">{{ editingId() ? 'Save changes' : 'Create lesson' }}</button>
            @if (editingSectionId()) {
              <button type="button" (click)="detach()" class="btn-secondary !text-xs">Detach to standalone</button>
            }
          </div>
        </form>
      </div>
    </div>
  `,
})
export class AdminLessonsComponent implements OnInit {
  private readonly api = inject(CourseApi);
  readonly items = signal<LessonDto[]>([]);
  readonly editingId = signal<number | null>(null);
  readonly editingSectionId = signal<number | null>(null);
  readonly notice = signal('');
  readonly error = signal('');
  search = '';
  scope = 'all';

  form = { title: '', durationMinutes: 10, dripDays: 0, status: 'published', videoUrl: '', content: '', isPreview: false };

  ngOnInit(): void { void this.load(); }

  async load(): Promise<void> {
    try {
      const res = await this.api.listLessons({ search: this.search, scope: this.scope, limit: 60 });
      this.items.set(res.items);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  edit(l: LessonDto): void {
    this.editingId.set(l.id);
    this.editingSectionId.set(l.sectionId);
    this.form = {
      title: l.title,
      durationMinutes: l.durationMinutes,
      dripDays: l.dripDays,
      status: l.status,
      videoUrl: l.videoUrl ?? '',
      content: l.content ?? '',
      isPreview: l.isPreview,
    };
  }

  resetForm(): void {
    this.editingId.set(null);
    this.editingSectionId.set(null);
    this.form = { title: '', durationMinutes: 10, dripDays: 0, status: 'published', videoUrl: '', content: '', isPreview: false };
  }

  async save(detach = false): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const id = this.editingId();
      if (id) {
        await this.api.updateLesson(id, { ...this.form, detach });
        this.notice.set(detach ? 'Lesson detached to standalone library.' : 'Lesson updated.');
      } else {
        await this.api.createLesson(this.form);
        this.notice.set('Standalone lesson created.');
        this.resetForm();
      }
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  detach(): void { void this.save(true); }

  async remove(id: number): Promise<void> {
    await this.api.deleteLesson(id);
    if (this.editingId() === id) this.resetForm();
    await this.load();
  }
}
