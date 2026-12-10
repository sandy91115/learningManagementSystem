import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-admin-orders',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p class="eyebrow">Revenue Operations</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Orders, Invoices &amp; Refunds
          </h1>
        </div>
        <div class="flex gap-2">
          <button type="button" (click)="showConfig.set(!showConfig())" class="btn-secondary !text-xs">
            {{ showConfig() ? 'Hide GST Settings' : 'GST & Billing Config' }}
          </button>
          <button type="button" (click)="exportCsv()" class="btn-secondary !text-xs">↓ Export CSV</button>
        </div>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      @if (summary(); as s) {
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div class="panel"><p class="text-[11px] text-slate-500">Paid Revenue</p><p class="mt-1 text-xl font-bold text-violet-600">{{ commerce.formatInr(s.totalRevenue, '₹0') }}</p></div>
          <div class="panel"><p class="text-[11px] text-slate-500">GST Collected</p><p class="mt-1 text-xl font-bold">{{ commerce.formatInr(s.totalTax, '₹0') }}</p></div>
          <div class="panel"><p class="text-[11px] text-slate-500">Paid Orders</p><p class="mt-1 text-xl font-bold text-emerald-600">{{ s.paidCount }}</p></div>
          <div class="panel"><p class="text-[11px] text-slate-500">Pending</p><p class="mt-1 text-xl font-bold text-amber-600">{{ s.pendingCount }}</p></div>
          <div class="panel"><p class="text-[11px] text-slate-500">Refunded</p><p class="mt-1 text-xl font-bold text-rose-600">{{ s.refundedCount }}</p></div>
        </div>
      }

      @if (showConfig()) {
        <form (ngSubmit)="saveConfig()" class="panel grid gap-3 sm:grid-cols-6">
          <label class="field-label sm:col-span-2">Seller legal name<input type="text" [(ngModel)]="cfg.gstCompanyName" name="cName" /></label>
          <label class="field-label sm:col-span-2">GSTIN<input type="text" [(ngModel)]="cfg.gstNumber" name="gstin" placeholder="22AAAAA0000A1Z5" /></label>
          <label class="field-label sm:col-span-2">GST Rate (%)<input type="number" [(ngModel)]="cfg.gstRatePercent" name="gstRate" min="0" max="50" /></label>
          <label class="field-label sm:col-span-4">Billing address<input type="text" [(ngModel)]="cfg.gstAddress" name="addr" /></label>
          <div class="flex flex-col justify-end gap-1.5 text-xs sm:col-span-2">
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="cfg.gstEnabled" name="gstOn" /> Enable GST</label>
            <label class="flex items-center gap-2"><input type="checkbox" [(ngModel)]="cfg.manualPaymentsEnabled" name="manOn" /> Allow manual payments</label>
          </div>
          <div class="sm:col-span-6">
            <button type="submit" class="btn-primary !py-2 !text-xs">Save billing settings</button>
          </div>
        </form>
      }

      <section class="panel space-y-4">
        <form (ngSubmit)="load()" class="flex flex-wrap gap-2">
          <select [ngModel]="status()" (ngModelChange)="status.set($event); load()" name="st" class="!w-40 !py-1.5 !text-xs">
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="paid">Paid</option>
            <option value="refunded">Refunded</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <input type="text" [(ngModel)]="search" name="q" placeholder="Search invoice, learner, or course…" class="min-w-56 flex-1 !py-1.5 !text-xs" />
          <button type="submit" class="btn-secondary !py-1.5 !text-xs">Filter</button>
        </form>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Learner</th>
                <th>Summary</th>
                <th>Total / GST</th>
                <th>Status</th>
                <th>Date</th>
                <th class="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (o of items(); track o.id) {
                <tr>
                  <td class="font-mono text-xs font-semibold">{{ o.invoiceNumber }}</td>
                  <td>
                    <p class="font-semibold">{{ o.userName }}</p>
                    <p class="text-[11px] text-slate-500">{{ o.userEmail }}</p>
                  </td>
                  <td>
                    <p class="text-xs font-medium">{{ o.summaryTitle }}</p>
                    <p class="text-[11px] uppercase text-slate-500">{{ o.gateway }} {{ o.couponCode ? '· ' + o.couponCode : '' }}</p>
                  </td>
                  <td class="text-xs">
                    <p class="font-bold">{{ commerce.formatInr(o.amount, '₹0') }}</p>
                    @if (o.taxAmount > 0) { <p class="text-[11px] text-slate-500">incl. {{ commerce.formatInr(o.taxAmount) }} GST</p> }
                  </td>
                  <td>
                    <span class="badge" [class]="o.status === 'paid' ? 'badge-ok' : o.status === 'pending' ? 'badge-warn' : 'badge-down'">{{ o.status }}</span>
                  </td>
                  <td class="text-xs text-slate-500">{{ o.createdAt | date: 'mediumDate' }}</td>
                  <td class="space-x-1.5 text-right whitespace-nowrap">
                    <button type="button" (click)="downloadPdf(o)" class="btn-secondary !px-2 !py-1 !text-[11px]">PDF</button>
                    @if (o.status === 'pending' && !o.providerOrderId) {
                      <button type="button" (click)="settle(o.id, 'paid')" class="btn-primary !px-2 !py-1 !text-[11px]">Approve</button>
                      <button type="button" (click)="settle(o.id, 'cancelled')" class="btn-danger">Cancel</button>
                    }
                    @if (o.status === 'paid') {
                      <button type="button" (click)="refund(o)" class="btn-danger">Refund</button>
                    }
                  </td>
                </tr>
              } @empty {
                <tr><td colspan="7" class="py-8 text-center text-xs text-slate-500">No orders match these filters.</td></tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class AdminOrdersComponent implements OnInit {
  readonly commerce = inject(CommerceApi);

  readonly items = signal<any[]>([]);
  readonly summary = signal<any | null>(null);
  readonly status = signal('all');
  readonly showConfig = signal(false);
  readonly notice = signal('');
  readonly error = signal('');
  search = '';
  cfg: any = {
    gstEnabled: true,
    gstRatePercent: 18,
    gstCompanyName: 'Lokshala Learning Pvt. Ltd.',
    gstNumber: '',
    gstAddress: 'India',
    manualPaymentsEnabled: true,
  };

  async ngOnInit(): Promise<void> {
    const c = await this.commerce.getPublicConfig().catch(() => null);
    if (c?.config) this.cfg = { ...this.cfg, ...c.config };
    await this.load();
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const res = await this.commerce.listAdminOrders({ status: this.status(), search: this.search });
      this.items.set(res.items ?? []);
      this.summary.set(res.summary ?? null);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load orders.'));
    }
  }

  async saveConfig(): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.updateBillingConfig(this.cfg);
      this.notice.set(res.message || 'Billing config updated.');
      this.showConfig.set(false);
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async settle(id: number, status: 'paid' | 'cancelled'): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.settleOrder(id, status);
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async refund(o: any): Promise<void> {
    if (!confirm(`Issue full refund of ${this.commerce.formatInr(o.amount, '₹0')} for ${o.invoiceNumber}? Access will be revoked.`)) {
      return;
    }
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.refundOrder(o.id);
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async downloadPdf(o: any): Promise<void> {
    const blob = await this.commerce.downloadInvoicePdf(o.id);
    this.commerce.saveBlob(blob, `${o.invoiceNumber}.pdf`);
  }

  async exportCsv(): Promise<void> {
    const blob = await this.commerce.exportOrdersCsv({ status: this.status(), search: this.search });
    this.commerce.saveBlob(blob, 'lokshala-orders.csv');
  }
}
