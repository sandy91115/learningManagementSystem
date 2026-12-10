import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { extractApiError } from '../../core/guards/auth.guards';
import { AuthStore } from '../../core/services/auth.store';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-admin-earnings',
  imports: [FormsModule, DatePipe],
  template: `
    <div class="space-y-6">
      <div>
        <p class="eyebrow">Revenue Sharing</p>
        <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
          Earnings &amp; Payouts
        </h1>
      </div>

      @if (notice()) {
        <div class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{{ error() }}</div>
      }

      @if (data(); as d) {
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="panel"><p class="text-[11px] text-slate-500">My Earned</p><p class="mt-1 text-xl font-bold">{{ commerce.formatInr(d.mySummary.earned, '₹0') }}</p></div>
          <div class="panel"><p class="text-[11px] text-slate-500">Available to Withdraw</p><p class="mt-1 text-xl font-bold text-violet-600">{{ commerce.formatInr(d.mySummary.available, '₹0') }}</p></div>
          <div class="panel"><p class="text-[11px] text-slate-500">Pending Payouts</p><p class="mt-1 text-xl font-bold text-amber-600">{{ commerce.formatInr(d.mySummary.pendingPayouts, '₹0') }}</p></div>
          <div class="panel"><p class="text-[11px] text-slate-500">Paid Out</p><p class="mt-1 text-xl font-bold text-emerald-600">{{ commerce.formatInr(d.mySummary.paidOut, '₹0') }}</p></div>
        </div>

        @if (d.platformSummary; as p) {
          <div class="panel flex flex-wrap items-center justify-between gap-4 bg-slate-50 dark:bg-slate-900/60">
            <div class="text-xs space-y-0.5">
              <p class="font-bold text-slate-900 dark:text-white">Platform Totals (net ex-GST)</p>
              <p class="text-slate-600 dark:text-slate-300">
                Gross: <strong>{{ commerce.formatInr(p.gross, '₹0') }}</strong> ·
                Instructors: <strong>{{ commerce.formatInr(p.instructorShare, '₹0') }}</strong> ·
                Platform Fee: <strong>{{ commerce.formatInr(p.platformFee, '₹0') }}</strong>
              </p>
            </div>
            @if (auth.hasPermission('payouts.manage')) {
              <form (ngSubmit)="saveCommission()" class="flex flex-wrap items-end gap-2 text-xs">
                <label class="field-label !w-28">
                  Split (%)
                  <input type="number" [(ngModel)]="commissionPercent" name="comm" min="0" max="100" />
                </label>
                <label class="field-label !w-32">
                  Min payout (₹)
                  <input type="number" [(ngModel)]="minPayoutRupees" name="minP" min="1" />
                </label>
                <button type="submit" class="btn-secondary !py-2 !text-xs">Update</button>
              </form>
            }
          </div>
        }

        <form (ngSubmit)="requestWithdrawal()" class="panel grid gap-3 sm:grid-cols-6">
          <div class="sm:col-span-6">
            <h2 class="text-sm font-bold">Request Payout</h2>
            <p class="text-xs text-slate-500">Minimum threshold: {{ commerce.formatInr(d.config.minPayoutAmount) }}</p>
          </div>
          <label class="field-label sm:col-span-1">
            Amount (₹)
            <input type="number" [(ngModel)]="req.amountRupees" name="amt" min="1" required />
          </label>
          <label class="field-label sm:col-span-1">
            Method
            <select [(ngModel)]="req.method" name="method">
              <option value="bank_transfer">Bank transfer</option>
              <option value="upi">UPI</option>
              <option value="paypal">PayPal</option>
            </select>
          </label>
          <label class="field-label sm:col-span-3">
            Account / UPI details
            <input type="text" [(ngModel)]="req.accountDetails" name="acct" required placeholder="Account number + IFSC or UPI ID" />
          </label>
          <div class="flex items-end sm:col-span-1">
            <button type="submit" class="btn-primary w-full !py-2 !text-xs">Request</button>
          </div>
        </form>

        <section class="panel space-y-3">
          <h2 class="text-sm font-bold">Payout Requests</h2>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Instructor</th>
                  <th>Amount</th>
                  <th>Method &amp; Details</th>
                  <th>Status</th>
                  <th>Date</th>
                  @if (auth.hasPermission('payouts.manage')) { <th class="text-right">Action</th> }
                </tr>
              </thead>
              <tbody>
                @for (p of d.payouts; track p.id) {
                  <tr>
                    <td>
                      <p class="font-semibold">{{ p.instructorName }}</p>
                      <p class="text-[11px] text-slate-500">{{ p.instructorEmail }}</p>
                    </td>
                    <td class="font-bold">{{ commerce.formatInr(p.amount, '₹0') }}</td>
                    <td class="text-xs">
                      <span class="uppercase text-slate-500">{{ p.method }}</span> · {{ p.accountDetails }}
                      @if (p.reference) { <p class="font-mono text-[11px] text-slate-500">Ref: {{ p.reference }}</p> }
                    </td>
                    <td><span class="badge" [class]="p.status === 'paid' ? 'badge-ok' : p.status === 'pending' ? 'badge-warn' : 'badge-down'">{{ p.status }}</span></td>
                    <td class="text-xs text-slate-500">{{ p.createdAt | date: 'mediumDate' }}</td>
                    @if (auth.hasPermission('payouts.manage')) {
                      <td class="space-x-1.5 text-right whitespace-nowrap">
                        @if (p.status === 'pending') {
                          <button type="button" (click)="process(p.id, 'paid')" class="btn-primary !px-2 !py-1 !text-[11px]">Mark Paid</button>
                          <button type="button" (click)="process(p.id, 'rejected')" class="btn-danger">Reject</button>
                        }
                      </td>
                    }
                  </tr>
                } @empty {
                  <tr><td colspan="6" class="py-6 text-center text-xs text-slate-500">No payout requests yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>

        <section class="panel space-y-3">
          <h2 class="text-sm font-bold">Earnings Ledger</h2>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Instructor</th>
                  <th>Course</th>
                  <th>Gross (ex-GST)</th>
                  <th>Split</th>
                  <th>Instructor</th>
                  <th>Platform</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                @for (l of d.ledger; track l.id) {
                  <tr>
                    <td class="font-mono text-xs">{{ l.invoiceNumber }}</td>
                    <td class="text-xs">{{ l.instructorName }}</td>
                    <td class="text-xs font-medium">{{ l.courseTitle }}</td>
                    <td class="text-xs">{{ commerce.formatInr(l.grossAmount, '₹0') }}</td>
                    <td class="text-xs">{{ l.commissionRate }}%</td>
                    <td class="text-xs font-bold text-emerald-600">{{ commerce.formatInr(l.instructorAmount, '₹0') }}</td>
                    <td class="text-xs text-slate-500">{{ commerce.formatInr(l.platformFee, '₹0') }}</td>
                    <td><span class="badge" [class]="l.status === 'available' ? 'badge-ok' : 'badge-down'">{{ l.status }}</span></td>
                  </tr>
                } @empty {
                  <tr><td colspan="8" class="py-6 text-center text-xs text-slate-500">No earnings recorded yet.</td></tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    </div>
  `,
})
export class AdminEarningsComponent implements OnInit {
  readonly auth = inject(AuthStore);
  readonly commerce = inject(CommerceApi);

  readonly data = signal<any | null>(null);
  readonly notice = signal('');
  readonly error = signal('');
  commissionPercent = 70;
  minPayoutRupees = 500;
  req = { amountRupees: 500, method: 'bank_transfer', accountDetails: '' };

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const res = await this.commerce.getEarnings();
      this.data.set(res);
      this.commissionPercent = res.config?.defaultCommissionPercent ?? 70;
      this.minPayoutRupees = Math.round((res.config?.minPayoutAmount ?? 50000) / 100);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load earnings dashboard.'));
    }
  }

  async saveCommission(): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.updateCommissionConfig({
        defaultCommissionPercent: Number(this.commissionPercent),
        minPayoutAmount: Math.max(100, Math.round(Number(this.minPayoutRupees) * 100)),
      });
      this.notice.set(res.message || 'Commission settings updated.');
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async requestWithdrawal(): Promise<void> {
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.requestPayout({
        amount: Math.round(Number(this.req.amountRupees) * 100),
        method: this.req.method,
        accountDetails: this.req.accountDetails.trim(),
      });
      this.req.accountDetails = '';
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }

  async process(id: number, status: 'paid' | 'rejected'): Promise<void> {
    const reference = status === 'paid' ? (prompt('Enter bank/UTR payout reference (optional):') ?? '') : '';
    this.error.set('');
    this.notice.set('');
    try {
      const res = await this.commerce.processPayout(id, { status, reference });
      this.notice.set(res.message);
      await this.load();
    } catch (err) {
      this.error.set(extractApiError(err));
    }
  }
}
