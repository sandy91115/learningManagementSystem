import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import { CommerceApi } from '../../core/services/commerce.api';
import { EngagementApi } from '../../core/services/engagement.api';

@Component({
  selector: 'app-admin-reports',
  imports: [FormsModule],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Cross-Service Telemetry</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Statistics &amp; Reports
          </h1>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <select [ngModel]="range()" (ngModelChange)="range.set($event); load()" class="!w-36 !py-2 !text-xs">
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="365d">Last 365 days</option>
            <option value="custom">Custom range</option>
          </select>
          @if (range() === 'custom') {
            <input type="date" [(ngModel)]="fromDate" class="!w-36 !py-1.5 !text-xs" />
            <input type="date" [(ngModel)]="toDate" class="!w-36 !py-1.5 !text-xs" />
            <button type="button" (click)="load()" class="btn-secondary !py-2 !text-xs">Apply</button>
          }
          <button type="button" (click)="exportCsv()" class="btn-secondary !py-2 !text-xs">↓ Export CSV</button>
        </div>
      </div>

      @if (error()) {
        <p class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</p>
      }

      @if (report(); as r) {
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="panel">
            <p class="text-[11px] text-slate-500">Total Enrollments</p>
            <p class="mt-1 text-2xl font-bold">{{ r.kpis.totalEnrollments }}</p>
            <p class="mt-0.5 text-[11px] text-violet-600">+{{ r.kpis.periodEnrollments }} in window</p>
          </div>
          <div class="panel">
            <p class="text-[11px] text-slate-500">Completion Rate</p>
            <p class="mt-1 text-2xl font-bold text-emerald-600">{{ r.kpis.completionRate }}%</p>
            <p class="mt-0.5 text-[11px] text-slate-500">{{ r.kpis.completedEnrollments }} completed</p>
          </div>
          <div class="panel">
            <p class="text-[11px] text-slate-500">Quiz Pass Rate</p>
            <p class="mt-1 text-2xl font-bold">{{ r.kpis.quizPassRate }}%</p>
            <p class="mt-0.5 text-[11px] text-slate-500">{{ r.kpis.quizPassed }} / {{ r.kpis.quizSubmitted }} attempts</p>
          </div>
          <div class="panel">
            <p class="text-[11px] text-slate-500">Managed Courses</p>
            <p class="mt-1 text-2xl font-bold">{{ r.kpis.managedCourses }}</p>
            <p class="mt-0.5 text-[11px] text-slate-500">{{ r.kpis.activeEnrollments }} active learners</p>
          </div>
        </div>

        @if (r.revenue; as rev) {
          <section class="panel space-y-3">
            <h2 class="text-sm font-bold text-slate-900 dark:text-white">
              Revenue Summary ({{ r.from }} → {{ r.to }})
            </h2>
            <div class="grid gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
              <div><p class="text-slate-500">Gross Paid</p><p class="mt-0.5 text-base font-bold text-violet-600">{{ commerce.formatInr(rev.gross, '₹0') }}</p><p class="text-[10px] text-slate-400">{{ rev.paidCount }} order(s)</p></div>
              <div><p class="text-slate-500">Net (ex-GST)</p><p class="mt-0.5 text-base font-bold">{{ commerce.formatInr(rev.net, '₹0') }}</p></div>
              <div><p class="text-slate-500">GST Collected</p><p class="mt-0.5 text-base font-bold">{{ commerce.formatInr(rev.tax, '₹0') }}</p></div>
              <div><p class="text-slate-500">Discounts</p><p class="mt-0.5 text-base font-bold text-emerald-600">{{ commerce.formatInr(rev.discounts, '₹0') }}</p></div>
              <div><p class="text-slate-500">Refunded</p><p class="mt-0.5 text-base font-bold text-rose-600">{{ commerce.formatInr(rev.refunded, '₹0') }}</p><p class="text-[10px] text-slate-400">{{ rev.refundCount }} order(s)</p></div>
              <div><p class="text-slate-500">Active Members</p><p class="mt-0.5 text-base font-bold">{{ rev.activeSubscribers }}</p><p class="text-[10px] text-slate-400">{{ rev.bundleEnrollments }} bundles</p></div>
            </div>
          </section>
        }

        <!-- Enrollment Trend Bars -->
        <section class="panel space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-bold text-slate-900 dark:text-white">Enrollment Trend</h2>
            <span class="text-xs text-slate-500">{{ r.from }} to {{ r.to }}</span>
          </div>
          <div class="flex h-44 items-end gap-2 pt-4">
            @for (b of r.trend; track $index) {
              <div class="flex flex-1 flex-col items-center gap-1.5">
                <span class="text-[10px] font-semibold text-slate-500">{{ b.total }}</span>
                <div class="flex h-28 w-full items-end rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                  <div
                    class="w-full rounded bg-violet-600 transition-all"
                    [style.height.%]="barHeight(b.total)"
                    [title]="b.date + ': ' + b.total + ' enrollment(s)'"
                  ></div>
                </div>
                <span class="truncate text-[10px] text-slate-500">{{ b.label }}</span>
              </div>
            }
          </div>
        </section>

        <!-- Lesson Drop-off Funnel -->
        <section class="panel space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">Lesson Completion Funnel</h2>
              <p class="text-xs text-slate-500">Spot where enrolled learners drop off inside a course.</p>
            </div>
            <select [ngModel]="funnelCourseId()" (ngModelChange)="funnelCourseId.set($event); load()" class="!w-64 !py-1.5 !text-xs">
              @for (c of r.courses; track c.id) {
                <option [ngValue]="c.id">{{ c.title }}</option>
              }
            </select>
          </div>
          @if (r.funnel?.steps?.length) {
            <div class="space-y-2.5">
              @for (step of r.funnel.steps; track step.lessonId; let i = $index) {
                <div class="space-y-1 text-xs">
                  <div class="flex justify-between gap-2">
                    <span class="truncate font-medium">{{ i + 1 }}. {{ step.title }} <span class="text-slate-400">· {{ step.sectionTitle }}</span></span>
                    <span class="shrink-0 font-semibold">{{ step.completed }}/{{ r.funnel.totalEnrollments }} ({{ step.rate }}%)</span>
                  </div>
                  <div class="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div class="h-full rounded-full bg-violet-600" [style.width.%]="step.rate"></div>
                  </div>
                </div>
              }
            </div>
          } @else {
            <p class="text-xs text-slate-500">Select a course with published lessons to inspect completion funnel steps.</p>
          }
        </section>

        <!-- Per-course Table -->
        <section class="panel space-y-3">
          <h2 class="text-sm font-bold text-slate-900 dark:text-white">Course Breakdown</h2>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Status</th>
                  <th>Enrollments</th>
                  <th>Completed</th>
                  <th>Completion %</th>
                </tr>
              </thead>
              <tbody>
                @for (c of r.courses; track c.id) {
                  <tr>
                    <td class="font-semibold">{{ c.title }}</td>
                    <td><span class="badge" [class]="c.status === 'published' ? 'badge-ok' : 'badge-muted'">{{ c.status }}</span></td>
                    <td>{{ c.enrollments }}</td>
                    <td>{{ c.completed }}</td>
                    <td><span class="font-semibold">{{ c.completionRate }}%</span></td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="py-6 text-center text-xs text-slate-500">No managed courses found.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </div>
  `,
})
export class AdminReportsComponent implements OnInit {
  private readonly api = inject(EngagementApi);
  readonly commerce = inject(CommerceApi);

  readonly range = signal('30d');
  readonly funnelCourseId = signal(0);
  readonly report = signal<any | null>(null);
  readonly error = signal('');
  fromDate = '';
  toDate = '';

  readonly maxBucket = computed(() => {
    const trend = this.report()?.trend ?? [];
    return Math.max(1, ...trend.map((b: { total: number }) => Number(b.total) || 0));
  });

  ngOnInit(): void {
    void this.load();
  }

  barHeight(total: number): number {
    if (!total) return 4;
    return Math.max(10, Math.round((total / this.maxBucket()) * 100));
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const res = await this.api.getReport({
        range: this.range(),
        from: this.range() === 'custom' ? this.fromDate : undefined,
        to: this.range() === 'custom' ? this.toDate : undefined,
        courseId: this.funnelCourseId() || undefined,
      });
      this.report.set(res);
      if (!this.funnelCourseId() && res.funnel?.courseId) {
        this.funnelCourseId.set(res.funnel.courseId);
      }
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load analytics report.'));
    }
  }

  async exportCsv(): Promise<void> {
    const blob = await this.api.exportReportCsv({
      range: this.range(),
      from: this.range() === 'custom' ? this.fromDate : undefined,
      to: this.range() === 'custom' ? this.toDate : undefined,
    });
    this.commerce.saveBlob(blob, `lokshala-analytics-${this.range()}.csv`);
  }
}
