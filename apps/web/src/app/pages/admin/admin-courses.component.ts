import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-courses',
  imports: [FormsModule, RouterLink, DatePipe],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Course Studio · course-service</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Courses
          </h1>
          <p class="mt-1 text-sm text-slate-500">
            {{ total() }} course(s) · Create, publish, duplicate, or import/export Lokshala JSON v1 packages.
          </p>
        </div>
        <div class="flex flex-wrap gap-2">
          <label class="btn-secondary !text-xs cursor-pointer">
            Import JSON
            <input type="file" accept=".json,application/json" (change)="onImport($event)" class="hidden" />
          </label>
          <a routerLink="/admin/ai-studio" class="btn-secondary !text-xs">Generate with AI</a>
          <a routerLink="/admin/courses/new" class="btn-primary !text-xs">+ New course</a>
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

      <form (ngSubmit)="load()" class="flex flex-wrap gap-2.5">
        <input type="search" [(ngModel)]="search" name="search" placeholder="Search title or slug…" class="!w-64 !py-2 !text-xs" />
        <select [(ngModel)]="status" name="status" (change)="load()" class="!w-36 !py-2 !text-xs">
          <option value="all">All statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
        </select>
        <select [(ngModel)]="level" name="level" (change)="load()" class="!w-36 !py-2 !text-xs">
          <option value="all">All levels</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
        <button type="submit" class="btn-secondary !py-2 !text-xs">Filter</button>
      </form>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Course</th>
              <th>Status</th>
              <th>Price</th>
              <th>Structure</th>
              <th>Updated</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (c of items(); track c.id) {
              <tr>
                <td>
                  <a [routerLink]="['/admin/courses', c.id]" class="font-semibold text-slate-900 hover:text-violet-600 dark:text-white">
                    {{ c.title }}
                  </a>
                  <p class="text-xs text-slate-500"><code>/{{ c.slug }}</code> · {{ c.level }}</p>
                </td>
                <td>
                  <span class="badge capitalize" [class]="c.status === 'published' ? 'badge-ok' : c.status === 'draft' ? 'badge-warn' : 'badge-muted'">
                    {{ c.status }}
                  </span>
                </td>
                <td class="text-xs font-semibold">{{ api.formatPrice(c.effectivePrice) }}</td>
                <td class="text-xs text-slate-500">
                  {{ c.sectionCount }} sec · {{ c.lessonCount }} les · {{ c.quizCount }} quiz
                </td>
                <td class="text-xs text-slate-500">{{ c.updatedAt | date: 'mediumDate' }}</td>
                <td class="whitespace-nowrap text-right space-x-1.5">
                  <a [routerLink]="['/admin/courses', c.id]" class="btn-secondary !px-2.5 !py-1 !text-xs">Edit</a>
                  @if (c.status === 'published') {
                    <a [routerLink]="['/courses', c.slug]" class="btn-secondary !px-2.5 !py-1 !text-xs">View</a>
                  }
                  <button type="button" (click)="duplicate(c)" class="btn-secondary !px-2.5 !py-1 !text-xs">Copy</button>
                  <button type="button" (click)="exportJson(c)" class="btn-secondary !px-2.5 !py-1 !text-xs">Export</button>
                  <button type="button" (click)="remove(c)" class="btn-danger !px-2.5 !py-1">Delete</button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="py-10 text-center text-xs text-slate-500">
                  No courses yet. Click <strong>+ New course</strong> or try <strong>AI Studio</strong>.
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class AdminCoursesComponent implements OnInit {
  readonly api = inject(CourseApi);
  private readonly router = inject(Router);

  readonly items = signal<CourseSummaryDto[]>([]);
  readonly total = signal(0);
  readonly notice = signal('');
  readonly error = signal('');

  search = '';
  status = 'all';
  level = 'all';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const res = await this.api.listAdminCourses({
        search: this.search,
        status: this.status,
        level: this.level,
        limit: 50,
      });
      this.items.set(res.items);
      this.total.set(res.total);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load courses.'));
    }
  }

  async duplicate(c: CourseSummaryDto): Promise<void> {
    try {
      const res = await this.api.duplicateCourse(c.id);
      this.notice.set(`Duplicated as draft: "${res.course.title}".`);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async exportJson(c: CourseSummaryDto): Promise<void> {
    try {
      const blob = await this.api.exportCourseBlob(c.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `course-${c.slug}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async onImport(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error.set('');
    try {
      const res = await this.api.importCourseFile(file);
      await this.router.navigate(['/admin/courses', res.course.id]);
    } catch (err) {
      this.error.set(extractApiError(err, 'Course JSON import failed.'));
    }
  }

  async remove(c: CourseSummaryDto): Promise<void> {
    try {
      const res = await this.api.deleteCourse(c.id);
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
