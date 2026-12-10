import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import type { CourseSummaryDto, TaxonomyItemDto } from '../../core/models/course.models';
import { CommerceApi } from '../../core/services/commerce.api';
import { CourseApi } from '../../core/services/course.api';

@Component({
  selector: 'app-admin-memberships',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Recurring Revenue</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Memberships &amp; Subscriptions
          </h1>
        </div>
        <div class="flex rounded-xl bg-slate-200/70 p-1 text-xs font-semibold dark:bg-slate-800">
          <button type="button" (click)="tab.set('plans')" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'plans' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
            Plans ({{ plans().length }})
          </button>
          <button type="button" (click)="tab.set('subs'); loadSubs()" class="rounded-lg px-3.5 py-1.5" [class]="tab() === 'subs' ? 'bg-white text-slate-900 dark:bg-slate-900 dark:text-white' : 'text-slate-600'">
            Subscribers ({{ subs().length }})
          </button>
        </div>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
          {{ notice() }}
        </div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      @if (tab() === 'plans') {
        <form (ngSubmit)="savePlan()" class="panel space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold">{{ editingId() ? 'Edit Plan #' + editingId() : 'Create Membership Plan' }}</h2>
            @if (editingId()) {
              <button type="button" (click)="reset()" class="btn-secondary !py-1 !text-xs">Cancel</button>
            }
          </div>
          <div class="grid gap-3 sm:grid-cols-6">
            <label class="field-label sm:col-span-2">
              Plan name
              <input type="text" [(ngModel)]="form.name" name="name" required placeholder="e.g. Lokshala Pro" />
            </label>
            <label class="field-label sm:col-span-1">
              Price (₹)
              <input type="number" [(ngModel)]="form.priceRupees" name="price" min="0" />
            </label>
            <label class="field-label sm:col-span-1">
              Interval
              <select [(ngModel)]="form.interval" name="interval">
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
                <option value="lifetime">Lifetime</option>
              </select>
            </label>
            <label class="field-label sm:col-span-1">
              Trial days
              <input type="number" [(ngModel)]="form.trialDays" name="trial" min="0" max="365" />
            </label>
            <label class="field-label sm:col-span-1">
              Scope
              <select [(ngModel)]="form.scope" name="scope">
                <option value="all">All courses</option>
                <option value="category">One category</option>
                <option value="selected">Selected courses</option>
              </select>
            </label>

            @if (form.scope === 'category') {
              <label class="field-label sm:col-span-3">
                Category
                <select [(ngModel)]="form.categoryId" name="categoryId">
                  @for (cat of categories(); track cat.id) {
                    <option [ngValue]="cat.id">{{ cat.name }}</option>
                  }
                </select>
              </label>
            }
            <label class="field-label" [class]="form.scope === 'category' ? 'sm:col-span-3' : 'sm:col-span-6'">
              Razorpay Plan ID (optional, e.g. plan_xxxxx)
              <input type="text" [(ngModel)]="form.razorpayPlanId" name="rzpPlan" placeholder="Leave blank for manual / trial billing" />
            </label>
            <label class="field-label sm:col-span-6">
              Description
              <textarea [(ngModel)]="form.description" name="desc" rows="2"></textarea>
            </label>

            @if (form.scope === 'selected') {
              <div class="flex flex-wrap gap-2 sm:col-span-6">
                @for (c of courses(); track c.id) {
                  <label class="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700">
                    <input type="checkbox" [checked]="selectedCourseIds.has(c.id)" (change)="toggleCourse(c.id)" />
                    {{ c.title }}
                  </label>
                }
              </div>
            }

            <div class="flex flex-wrap gap-5 text-xs sm:col-span-6">
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.active" name="active" /> Active</label>
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.featured" name="featured" /> Featured</label>
              <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="form.certificateEnabled" name="cert" /> Certificates enabled</label>
            </div>
          </div>
          <button type="submit" [disabled]="saving()" class="btn-primary !text-xs">
            {{ saving() ? 'Saving…' : editingId() ? 'Save plan' : '+ Create plan' }}
          </button>
        </form>

        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th>Scope</th>
                  <th>Pricing</th>
                  <th>Subscribers</th>
                  <th>Status</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                @for (p of plans(); track p.id) {
                  <tr>
                    <td>
                      <p class="font-semibold">{{ p.name }}</p>
                      <p class="text-[11px] text-slate-500">{{ p.razorpayPlanId || 'Manual / Free / Trial' }}</p>
                    </td>
                    <td class="capitalize text-xs">{{ p.scope }}</td>
                    <td class="text-xs font-semibold">{{ commerce.formatInr(p.price) }} / {{ p.interval }} {{ p.trialDays ? '(' + p.trialDays + 'd trial)' : '' }}</td>
                    <td class="text-xs">{{ p.activeSubscribers }}</td>
                    <td><span class="badge" [class]="p.active ? 'badge-ok' : 'badge-muted'">{{ p.active ? 'active' : 'hidden' }}</span></td>
                    <td class="space-x-2 text-right whitespace-nowrap">
                      <button type="button" (click)="editPlan(p)" class="btn-secondary !px-2.5 !py-1 !text-[11px]">Edit</button>
                      <button type="button" (click)="deletePlan(p.id)" class="btn-danger">Delete</button>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="py-8 text-center text-xs text-slate-500">No membership plans yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }

      @if (tab() === 'subs') {
        <section class="panel space-y-4">
          <div class="flex flex-wrap gap-2">
            <select [ngModel]="subStatus()" (ngModelChange)="subStatus.set($event); loadSubs()" class="!w-40 !py-1.5 !text-xs">
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="active">Active</option>
              <option value="trialing">Trialing</option>
              <option value="past_due">Past due</option>
              <option value="cancelled">Cancelled</option>
              <option value="expired">Expired</option>
            </select>
            <input type="text" [(ngModel)]="subSearch" (keyup.enter)="loadSubs()" placeholder="Search learner or plan…" class="!w-60 !py-1.5 !text-xs" />
            <button type="button" (click)="loadSubs()" class="btn-secondary !py-1.5 !text-xs">Filter</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Subscriber</th>
                  <th>Plan</th>
                  <th>Gateway</th>
                  <th>Period end</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                @for (s of subs(); track s.id) {
                  <tr>
                    <td>
                      <p class="font-semibold">{{ s.userName }}</p>
                      <p class="text-[11px] text-slate-500">{{ s.userEmail }}</p>
                    </td>
                    <td class="text-xs">{{ s.planName }} ({{ s.planInterval }})</td>
                    <td class="uppercase text-xs text-slate-500">{{ s.gateway }}</td>
                    <td class="text-xs text-slate-500">{{ s.currentPeriodEnd ? (s.currentPeriodEnd | date: 'mediumDate') : '—' }}</td>
                    <td>
                      <select [ngModel]="s.status" (ngModelChange)="setSubStatus(s.id, $event)" class="!w-32 !py-1 !text-xs">
                        <option value="pending">Pending</option>
                        <option value="active">Active</option>
                        <option value="trialing">Trialing</option>
                        <option value="past_due">Past due</option>
                        <option value="cancelled">Cancelled</option>
                        <option value="expired">Expired</option>
                      </select>
                    </td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="py-8 text-center text-xs text-slate-500">No subscriptions found.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </div>
  `,
})
export class AdminMembershipsComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  private readonly courseApi = inject(CourseApi);

  readonly tab = signal<'plans' | 'subs'>('plans');
  readonly plans = signal<any[]>([]);
  readonly subs = signal<any[]>([]);
  readonly courses = signal<CourseSummaryDto[]>([]);
  readonly categories = signal<TaxonomyItemDto[]>([]);
  readonly editingId = signal<number | null>(null);
  readonly saving = signal(false);
  readonly subStatus = signal('all');
  readonly notice = signal('');
  readonly error = signal('');

  subSearch = '';
  selectedCourseIds = new Set<number>();
  form = this.blank();

  private blank() {
    return {
      name: '',
      description: '',
      scope: 'all',
      categoryId: null as number | null,
      interval: 'monthly',
      priceRupees: 999,
      trialDays: 7,
      razorpayPlanId: '',
      certificateEnabled: true,
      active: true,
      featured: false,
    };
  }

  async ngOnInit(): Promise<void> {
    const [cRes, catRes] = await Promise.all([
      this.courseApi.listAdminCourses({ page: 1, limit: 100 }).catch(() => ({ items: [] })),
      this.courseApi.listPublicTaxonomy('categories').catch(() => ({ items: [] })),
    ]);
    this.courses.set(cRes.items);
    this.categories.set(catRes.items);
    await Promise.all([this.loadPlans(), this.loadSubs()]);
  }

  async loadPlans(): Promise<void> {
    try {
      this.plans.set((await this.commerce.listAdminPlans()).items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load plans.'));
    }
  }

  async loadSubs(): Promise<void> {
    try {
      const res = await this.commerce.listAdminSubscriptions({ status: this.subStatus(), search: this.subSearch });
      this.subs.set(res.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load subscriptions.'));
    }
  }

  toggleCourse(id: number): void {
    if (this.selectedCourseIds.has(id)) this.selectedCourseIds.delete(id);
    else this.selectedCourseIds.add(id);
  }

  editPlan(p: any): void {
    this.editingId.set(p.id);
    this.form = {
      name: p.name,
      description: p.description ?? '',
      scope: p.scope,
      categoryId: p.categoryId,
      interval: p.interval,
      priceRupees: Math.round((p.price ?? 0) / 100),
      trialDays: p.trialDays ?? 0,
      razorpayPlanId: p.razorpayPlanId ?? '',
      certificateEnabled: Boolean(p.certificateEnabled),
      active: Boolean(p.active),
      featured: Boolean(p.featured),
    };
    this.selectedCourseIds = new Set(p.courseIds ?? []);
  }

  reset(): void {
    this.editingId.set(null);
    this.form = this.blank();
    this.selectedCourseIds = new Set();
  }

  async savePlan(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    const payload = {
      name: this.form.name.trim(),
      description: this.form.description.trim() || null,
      scope: this.form.scope,
      categoryId: this.form.scope === 'category' ? this.form.categoryId : null,
      interval: this.form.interval,
      price: Math.max(0, Math.round((Number(this.form.priceRupees) || 0) * 100)),
      trialDays: Number(this.form.trialDays) || 0,
      razorpayPlanId: this.form.razorpayPlanId.trim() || null,
      certificateEnabled: this.form.certificateEnabled,
      active: this.form.active,
      featured: this.form.featured,
      courseIds: [...this.selectedCourseIds],
    };
    try {
      const id = this.editingId();
      const res = id ? await this.commerce.updatePlan(id, payload) : await this.commerce.createPlan(payload);
      this.notice.set(res.message || 'Plan saved.');
      this.reset();
      await this.loadPlans();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to save plan.'));
    } finally {
      this.saving.set(false);
    }
  }

  async deletePlan(id: number): Promise<void> {
    await this.commerce.deletePlan(id);
    this.notice.set('Plan deleted.');
    await this.loadPlans();
  }

  async setSubStatus(id: number, status: string): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.adminUpdateSubscription(id, status);
      this.notice.set(res.message);
      await this.loadSubs();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
