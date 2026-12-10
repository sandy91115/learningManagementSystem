import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { CommerceApi } from '../../core/services/commerce.api';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-bundles',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Catalog Packaging</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Course Bundles
        </h1>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {{ notice() }}
        </div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      <form (ngSubmit)="save()" class="panel space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-bold text-slate-900 dark:text-white">
            {{ editingId() ? 'Edit Bundle #' + editingId() : 'Create Course Bundle' }}
          </h2>
          @if (editingId()) {
            <button type="button" (click)="resetForm()" class="btn-secondary !py-1 !text-xs">Cancel edit</button>
          }
        </div>
        <div class="grid gap-3 sm:grid-cols-6">
          <label class="field-label sm:col-span-3">
            Bundle title
            <input type="text" [(ngModel)]="form.title" name="title" required placeholder="e.g. Full-Stack Angular & NestJS Track" />
          </label>
          <label class="field-label sm:col-span-1">
            Price (₹)
            <input type="number" [(ngModel)]="form.priceRupees" name="price" min="0" step="1" />
          </label>
          <label class="field-label sm:col-span-1">
            Status
            <select [(ngModel)]="form.status" name="status">
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <label class="field-label sm:col-span-1">
            Access days
            <input type="number" [(ngModel)]="form.accessDays" name="accessDays" min="1" placeholder="Lifetime" />
          </label>
          <label class="field-label sm:col-span-6">
            Summary
            <input type="text" [(ngModel)]="form.summary" name="summary" required placeholder="Short value proposition displayed on the storefront…" />
          </label>
          <label class="field-label sm:col-span-6">
            Description (optional)
            <textarea [(ngModel)]="form.description" name="description" rows="2"></textarea>
          </label>
          <div class="flex flex-wrap gap-5 text-xs sm:col-span-6">
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.evergreen" name="evergreen" /> Evergreen (auto-grant newly added courses)</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.certificateEnabled" name="cert" /> Issue bundle certificate</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.featured" name="featured" /> Featured</label>
          </div>
          <div class="space-y-2 sm:col-span-6">
            <p class="text-xs font-semibold text-slate-600 dark:text-slate-300">Included courses ({{ selectedIds.length }} selected, ordered)</p>
            <div class="flex flex-wrap gap-2">
              @for (c of courses(); track c.id) {
                <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">
                  <input type="checkbox" [checked]="selectedIds.includes(c.id)" (change)="toggleCourse(c.id)" />
                  {{ c.title }} ({{ commerce.formatInr(c.effectivePrice) }})
                </label>
              }
            </div>
            @if (selectedIds.length > 1) {
              <div class="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                @for (cid of selectedIds; track cid; let i = $index) {
                  <span class="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                    {{ i + 1 }}. {{ courseTitle(cid) }}
                    <button type="button" (click)="move(i, -1)" [disabled]="i === 0" class="px-0.5 text-slate-500 hover:text-slate-900">‹</button>
                    <button type="button" (click)="move(i, 1)" [disabled]="i === selectedIds.length - 1" class="px-0.5 text-slate-500 hover:text-slate-900">›</button>
                  </span>
                }
              </div>
            }
          </div>
        </div>
        <button type="submit" [disabled]="saving()" class="btn-primary !text-xs">
          {{ saving() ? 'Saving…' : editingId() ? 'Save changes' : '+ Create bundle' }}
        </button>
      </form>

      <section class="panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Bundle</th>
                <th>Courses</th>
                <th>Price</th>
                <th>Learners</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (b of bundles(); track b.id) {
                <tr>
                  <td>
                    <p class="font-semibold text-slate-900 dark:text-white">{{ b.title }}</p>
                    <p class="text-[11px] text-slate-500">/{{ b.slug }} {{ b.evergreen ? '· Evergreen' : '' }} {{ b.certificateEnabled ? '· Cert' : '' }}</p>
                  </td>
                  <td class="text-xs">{{ b.courseIds.length }} course(s)</td>
                  <td class="font-semibold">{{ commerce.formatInr(b.price) }}</td>
                  <td class="text-xs">{{ b.enrollmentCount }}</td>
                  <td><span class="badge" [class]="b.status === 'published' ? 'badge-ok' : 'badge-muted'">{{ b.status }}</span></td>
                  <td class="space-x-2 text-right whitespace-nowrap">
                    <button type="button" (click)="edit(b)" class="btn-secondary !px-2.5 !py-1 !text-[11px]">Edit</button>
                    @if (b.evergreen && b.status === 'published') {
                      <button type="button" (click)="sync(b.id)" class="btn-secondary !px-2.5 !py-1 !text-[11px]">Sync</button>
                    }
                    <button type="button" (click)="remove(b.id)" class="btn-danger">Delete</button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="6" class="py-8 text-center text-xs text-slate-500">No bundles created yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class AdminBundlesComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  private readonly courseApi = inject(CourseApi);

  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly bundles = signal<any[]>([]);
  readonly editingId = signal<number | null>(null);
  readonly saving = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  selectedIds: number[] = [];
  form = this.blankForm();

  private blankForm() {
    return {
      title: '',
      summary: '',
      description: '',
      priceRupees: 2999,
      status: 'published',
      accessDays: null as number | null,
      evergreen: true,
      certificateEnabled: true,
      featured: false,
    };
  }

  async ngOnInit(): Promise<void> {
    const cRes = await this.courseApi.listAdminCourses({ page: 1, limit: 100 }).catch(() => ({ items: [] }));
    this.courses.set(cRes.items);
    await this.load();
  }

  async load(): Promise<void> {
    try {
      const res = await this.commerce.listAdminBundles();
      this.bundles.set(res.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load bundles.'));
    }
  }

  courseTitle(id: number): string {
    return this.courses().find((c) => c.id === id)?.title ?? `#${id}`;
  }

  toggleCourse(id: number): void {
    const idx = this.selectedIds.indexOf(id);
    if (idx >= 0) this.selectedIds.splice(idx, 1);
    else this.selectedIds.push(id);
  }

  move(idx: number, delta: number): void {
    const target = idx + delta;
    if (target < 0 || target >= this.selectedIds.length) return;
    [this.selectedIds[idx], this.selectedIds[target]] = [this.selectedIds[target], this.selectedIds[idx]];
  }

  edit(b: any): void {
    this.editingId.set(b.id);
    this.form = {
      title: b.title,
      summary: b.summary,
      description: b.description ?? '',
      priceRupees: Math.round((b.price ?? 0) / 100),
      status: b.status,
      accessDays: b.accessDays,
      evergreen: Boolean(b.evergreen),
      certificateEnabled: Boolean(b.certificateEnabled),
      featured: Boolean(b.featured),
    };
    this.selectedIds = [...(b.courseIds ?? [])];
  }

  resetForm(): void {
    this.editingId.set(null);
    this.form = this.blankForm();
    this.selectedIds = [];
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    const payload = {
      title: this.form.title.trim(),
      summary: this.form.summary.trim(),
      description: this.form.description.trim() || null,
      price: Math.max(0, Math.round((Number(this.form.priceRupees) || 0) * 100)),
      status: this.form.status,
      accessDays: this.form.accessDays ? Number(this.form.accessDays) : null,
      evergreen: this.form.evergreen,
      certificateEnabled: this.form.certificateEnabled,
      featured: this.form.featured,
      courseIds: [...this.selectedIds],
    };
    try {
      const id = this.editingId();
      const res = id ? await this.commerce.updateBundle(id, payload) : await this.commerce.createBundle(payload);
      this.notice.set(res.message || 'Bundle saved.');
      this.resetForm();
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to save bundle.'));
    } finally {
      this.saving.set(false);
    }
  }

  async sync(id: number): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.syncBundle(id);
      this.notice.set(res.message);
    } catch (err) {
      this.error.set(extractApiError(err, 'Sync failed.'));
    }
  }

  async remove(id: number): Promise<void> {
    try {
      await this.commerce.deleteBundle(id);
      this.notice.set('Bundle deleted.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
