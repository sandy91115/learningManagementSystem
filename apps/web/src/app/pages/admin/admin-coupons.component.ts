import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto } from '../../core/models/course.models';
import { CommerceApi } from '../../core/services/commerce.api';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-coupons',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Promotions</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Discount Coupons
        </h1>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      <form (ngSubmit)="create()" class="panel grid gap-3 sm:grid-cols-6">
        <label class="field-label sm:col-span-2">
          Code
          <input type="text" [(ngModel)]="draft.code" name="code" required placeholder="WELCOME20" class="uppercase" />
        </label>
        <label class="field-label">
          Type
          <select [(ngModel)]="draft.type" name="type">
            <option value="percent">Percent (%)</option>
            <option value="fixed">Fixed (₹)</option>
          </select>
        </label>
        <label class="field-label">
          {{ draft.type === 'percent' ? 'Percent (1–100)' : 'Amount (₹)' }}
          <input type="number" [(ngModel)]="draft.value" name="value" min="1" [max]="draft.type === 'percent' ? 100 : 1000000" required />
        </label>
        <label class="field-label">
          Usage limit
          <input type="number" [(ngModel)]="draft.usageLimit" name="limit" min="1" placeholder="Unlimited" />
        </label>
        <label class="field-label">
          Expires at
          <input type="datetime-local" [(ngModel)]="draft.expiresAt" name="exp" />
        </label>
        <label class="field-label sm:col-span-4">
          Scope (blank = global across courses &amp; bundles)
          <select [(ngModel)]="draft.courseId" name="courseId">
            <option [ngValue]="null">Global coupon</option>
            @for (c of courses(); track c.id) {
              <option [ngValue]="c.id">{{ c.title }}</option>
            }
          </select>
        </label>
        <div class="flex items-end sm:col-span-2">
          <button type="submit" [disabled]="saving()" class="btn-primary w-full !py-2 !text-xs">
            {{ saving() ? 'Creating…' : '+ Create coupon' }}
          </button>
        </div>
      </form>

      <section class="panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Discount</th>
                <th>Scope</th>
                <th>Usage</th>
                <th>Expiry</th>
                <th>Status</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (c of items(); track c.id) {
                <tr>
                  <td class="font-mono font-bold">{{ c.code }}</td>
                  <td class="text-xs font-semibold">
                    {{ c.type === 'percent' ? c.value + '% off' : commerce.formatInr(c.value) + ' off' }}
                  </td>
                  <td class="text-xs text-slate-600 dark:text-slate-300">{{ c.courseTitle || 'Global' }}</td>
                  <td class="text-xs">{{ c.usedCount }} / {{ c.usageLimit ?? '∞' }}</td>
                  <td class="text-xs text-slate-500">{{ c.expiresAt ? (c.expiresAt | date: 'mediumDate') : 'No expiry' }}</td>
                  <td>
                    <span class="badge" [class]="c.active ? 'badge-ok' : 'badge-muted'">{{ c.active ? 'active' : 'paused' }}</span>
                  </td>
                  <td class="space-x-2 text-right whitespace-nowrap">
                    <button type="button" (click)="toggle(c)" class="btn-secondary !px-2.5 !py-1 !text-[11px]">
                      {{ c.active ? 'Pause' : 'Activate' }}
                    </button>
                    <button type="button" (click)="remove(c.id)" class="btn-danger">Delete</button>
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="py-8 text-center text-xs text-slate-500">No coupons created yet.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class AdminCouponsComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  private readonly courseApi = inject(CourseApi);

  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly items = signal<any[]>([]);
  readonly saving = signal(false);
  readonly notice = signal('');
  readonly error = signal('');

  draft = {
    code: '',
    type: 'percent' as 'percent' | 'fixed',
    value: 20,
    courseId: null as number | null,
    usageLimit: null as number | null,
    expiresAt: '',
  };

  async ngOnInit(): Promise<void> {
    const cRes = await this.courseApi.listAdminCourses({ page: 1, limit: 100 }).catch(() => ({ items: [] }));
    this.courses.set(cRes.items);
    await this.load();
  }

  async load(): Promise<void> {
    try {
      this.items.set((await this.commerce.listAdminCoupons()).items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load coupons.'));
    }
  }

  async create(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const value = this.draft.type === 'fixed' ? Math.round(Number(this.draft.value) * 100) : Math.trunc(Number(this.draft.value));
      const res = await this.commerce.createCoupon({
        code: this.draft.code.trim().toUpperCase(),
        type: this.draft.type,
        value,
        courseId: this.draft.courseId,
        usageLimit: this.draft.usageLimit,
        expiresAt: this.draft.expiresAt ? new Date(this.draft.expiresAt).toISOString() : null,
      });
      this.draft.code = '';
      this.draft.expiresAt = '';
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to create coupon.'));
    } finally {
      this.saving.set(false);
    }
  }

  async toggle(c: any): Promise<void> {
    await this.commerce.updateCoupon(c.id, { active: !c.active });
    await this.load();
  }

  async remove(id: number): Promise<void> {
    await this.commerce.deleteCoupon(id);
    this.notice.set('Coupon deleted.');
    await this.load();
  }
}
