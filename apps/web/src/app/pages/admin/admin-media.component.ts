import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto, MediaAssetDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-media',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Course Studio · Binary Storage</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">Media Library</h1>
        <p class="mt-1 text-sm text-slate-500">Upload course cover images, videos, audio clips, PDFs, or archives via the API Gateway.</p>
      </div>

      @if (notice()) { <p class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">{{ notice() }}</p> }
      @if (error()) { <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">{{ error() }}</p> }

      <form (ngSubmit)="upload()" class="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label class="field-label">Title <input type="text" [(ngModel)]="title" name="title" placeholder="Course Cover" /></label>
        <label class="field-label">
          Course (optional)
          <select [(ngModel)]="courseId" name="courseId">
            <option [ngValue]="0">General library</option>
            @for (c of courses(); track c.id) { <option [ngValue]="c.id">{{ c.title }}</option> }
          </select>
        </label>
        <label class="field-label">File <input type="file" (change)="onFile($event)" required /></label>
        <div class="flex flex-col justify-end gap-2">
          <label class="flex items-center gap-2 text-xs">
            <input type="checkbox" [(ngModel)]="setAsCourseCover" name="setAsCourseCover" /> Set as course cover
          </label>
          <button type="submit" [disabled]="uploading() || !file" class="btn-primary !py-2 !text-xs">
            {{ uploading() ? 'Uploading…' : 'Upload asset' }}
          </button>
        </div>
      </form>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        @for (a of items(); track a.id) {
          <div class="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            @if (a.kind === 'image') {
              <img [src]="api.mediaUrl(a.url)" [alt]="a.title" class="h-36 w-full object-cover" />
            } @else {
              <div class="flex h-36 items-center justify-center bg-slate-100 text-xs font-bold uppercase tracking-[0.14em] text-slate-500 dark:bg-slate-800">
                {{ a.kind }}
              </div>
            }
            <div class="space-y-1 p-3.5 text-xs">
              <p class="truncate font-semibold">{{ a.title }}</p>
              <p class="truncate text-[11px] text-slate-500">{{ (a.size / 1024).toFixed(1) }} KB · {{ a.courseTitle || 'Library' }}</p>
              <div class="flex items-center justify-between pt-2">
                <a [href]="api.mediaUrl(a.url)" target="_blank" rel="noopener" class="font-semibold text-violet-600 hover:underline">Open ↗</a>
                <button type="button" (click)="remove(a.id)" class="btn-danger !px-2 !py-0.5">Delete</button>
              </div>
            </div>
          </div>
        } @empty {
          <p class="panel sm:col-span-2 lg:col-span-4 text-center text-xs text-slate-500">No media files uploaded yet.</p>
        }
      </div>
    </div>
  `,
})
export class AdminMediaComponent implements OnInit {
  readonly api = inject(CourseApi);
  readonly items = signal<MediaAssetDto[]>([]);
  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly uploading = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  title = '';
  courseId = 0;
  setAsCourseCover = false;
  file: File | null = null;

  async ngOnInit(): Promise<void> {
    const courses = await this.api.listAdminCourses({ limit: 100 }).catch(() => ({ items: [] }));
    this.courses.set(courses.items);
    await this.load();
  }

  async load(): Promise<void> {
    const res = await this.api.listMedia({ limit: 48 }).catch(() => ({ items: [] }));
    this.items.set(res.items);
  }

  onFile(event: Event): void {
    this.file = (event.target as HTMLInputElement).files?.[0] ?? null;
  }

  async upload(): Promise<void> {
    if (!this.file) return;
    this.uploading.set(true); this.error.set(''); this.notice.set('');
    const form = new FormData();
    form.append('file', this.file);
    if (this.title.trim()) form.append('title', this.title.trim());
    if (this.courseId > 0) form.append('courseId', String(this.courseId));
    form.append('setAsCourseCover', String(this.setAsCourseCover));
    try {
      await this.api.uploadMedia(form);
      this.title = ''; this.file = null; this.setAsCourseCover = false;
      this.notice.set('File uploaded and registered.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    } finally {
      this.uploading.set(false);
    }
  }

  async remove(id: number): Promise<void> {
    await this.api.deleteMedia(id);
    await this.load();
  }
}
