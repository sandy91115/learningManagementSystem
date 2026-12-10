import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { TaxonomyItemDto, TaxonomyType } from '../../core/models/course.models';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-taxonomy',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">System & Setup · Discovery</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">Categories & Tags</h1>
        </div>
        <div class="flex rounded-xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800">
          <button type="button" (click)="switchType('categories')" class="rounded-lg px-3.5 py-1.5" [class]="type() === 'categories' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">Categories</button>
          <button type="button" (click)="switchType('tags')" class="rounded-lg px-3.5 py-1.5" [class]="type() === 'tags' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">Tags</button>
        </div>
      </div>

      @if (error()) { <p class="text-xs text-rose-600">{{ error() }}</p> }

      <form (ngSubmit)="save()" class="panel flex flex-wrap gap-3">
        <input type="text" [(ngModel)]="name" name="name" required [placeholder]="type() === 'categories' ? 'New category name…' : 'New tag name…'" class="min-w-56 flex-1" />
        <input type="text" [(ngModel)]="slug" name="slug" placeholder="Optional slug" class="w-48" />
        <button type="submit" class="btn-primary">{{ editingId() ? 'Update' : 'Add' }}</button>
        @if (editingId()) {
          <button type="button" (click)="editingId.set(null); name = ''; slug = ''" class="btn-secondary">Cancel</button>
        }
      </form>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr><th>Name</th><th>Slug</th><th>Courses</th><th></th></tr>
          </thead>
          <tbody>
            @for (item of items(); track item.id) {
              <tr>
                <td class="font-semibold">{{ item.name }}</td>
                <td class="font-mono text-xs text-slate-500">{{ item.slug }}</td>
                <td class="text-xs tabular-nums">{{ item.courseCount }}</td>
                <td class="text-right space-x-1.5">
                  <button type="button" (click)="editingId.set(item.id); name = item.name; slug = item.slug" class="btn-secondary !px-2.5 !py-1 !text-xs">Edit</button>
                  <button type="button" (click)="remove(item.id)" class="btn-danger !px-2.5 !py-1">Delete</button>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="4" class="text-center text-xs text-slate-500">None yet.</td></tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class AdminTaxonomyComponent implements OnInit {
  private readonly api = inject(CourseApi);
  readonly type = signal<TaxonomyType>('categories');
  readonly items = signal<TaxonomyItemDto[]>([]);
  readonly editingId = signal<number | null>(null);
  readonly error = signal('');
  name = '';
  slug = '';

  ngOnInit(): void { void this.load(); }

  switchType(next: TaxonomyType): void {
    this.type.set(next);
    this.editingId.set(null);
    this.name = '';
    this.slug = '';
    void this.load();
  }

  async load(): Promise<void> {
    const res = await this.api.listTaxonomy(this.type()).catch(() => ({ items: [] }));
    this.items.set(res.items);
  }

  async save(): Promise<void> {
    this.error.set('');
    try {
      const id = this.editingId();
      if (id) await this.api.updateTaxonomy(this.type(), id, this.name, this.slug || undefined);
      else await this.api.createTaxonomy(this.type(), this.name, this.slug || undefined);
      this.editingId.set(null); this.name = ''; this.slug = '';
      await this.load();
    } catch (err) { this.error.set(extractApiError(err)); }
  }

  async remove(id: number): Promise<void> {
    await this.api.deleteTaxonomy(this.type(), id);
    await this.load();
  }
}
