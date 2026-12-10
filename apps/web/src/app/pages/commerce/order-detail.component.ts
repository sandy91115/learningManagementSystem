import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-order-detail',
  imports: [RouterLink, DatePipe],
  template: `
    <section class="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <a routerLink="/orders" class="text-xs font-semibold text-violet-600 hover:underline">← All orders</a>
        @if (invoice(); as inv) {
          <button type="button" (click)="downloadPdf()" class="btn-secondary !text-xs">
            ↓ Download GST Invoice PDF
          </button>
        }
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

      @if (invoice(); as inv) {
        <div class="panel space-y-6">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
            <div>
              <p class="eyebrow">Tax Invoice</p>
              <h1 class="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">{{ inv.invoiceNumber }}</h1>
              <p class="mt-1 text-xs text-slate-500">
                Issued {{ inv.issuedAt | date: 'medium' }}
                @if (inv.paidAt) { · Paid {{ inv.paidAt | date: 'medium' }} }
              </p>
            </div>
            <span class="badge" [class]="inv.status === 'paid' ? 'badge-ok' : inv.status === 'pending' ? 'badge-warn' : 'badge-down'">
              {{ inv.status }}
            </span>
          </div>

          <div class="grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <p class="font-semibold uppercase tracking-wider text-slate-400">Seller</p>
              <p class="mt-1 font-bold text-slate-900 dark:text-white">{{ inv.sellerName }}</p>
              <p class="text-slate-600 dark:text-slate-300">{{ inv.sellerAddress }}</p>
              @if (inv.sellerGstin) {
                <p class="mt-0.5 font-mono text-[11px] text-slate-500">GSTIN: {{ inv.sellerGstin }}</p>
              }
            </div>
            <div>
              <p class="font-semibold uppercase tracking-wider text-slate-400">Billed To</p>
              <p class="mt-1 font-bold text-slate-900 dark:text-white">{{ inv.buyerName }}</p>
              <p class="text-slate-600 dark:text-slate-300">{{ inv.buyerEmail }}</p>
              @if (inv.reference) {
                <p class="mt-0.5 font-mono text-[11px] text-slate-500">Ref: {{ inv.reference }}</p>
              }
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Unit</th>
                  <th>Discount</th>
                  <th>GST</th>
                  <th class="text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                @for (item of inv.items; track item.courseId) {
                  <tr>
                    <td class="font-medium">{{ item.courseTitle }}</td>
                    <td>{{ commerce.formatInr(item.unitPrice, '₹0') }}</td>
                    <td class="text-emerald-600">-{{ commerce.formatInr(item.discountAmount, '₹0') }}</td>
                    <td>{{ commerce.formatInr(item.taxAmount, '₹0') }}</td>
                    <td class="text-right font-semibold">{{ commerce.formatInr(item.totalAmount, '₹0') }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <dl class="ml-auto max-w-xs space-y-1.5 text-xs">
            <div class="flex justify-between"><dt class="text-slate-500">Subtotal</dt><dd>{{ commerce.formatInr(inv.subtotalAmount, '₹0') }}</dd></div>
            <div class="flex justify-between">
              <dt class="text-slate-500">Discount {{ inv.couponCode ? '(' + inv.couponCode + ')' : '' }}</dt>
              <dd class="text-emerald-600">-{{ commerce.formatInr(inv.discountAmount, '₹0') }}</dd>
            </div>
            <div class="flex justify-between"><dt class="text-slate-500">GST ({{ inv.taxRate }}%)</dt><dd>{{ commerce.formatInr(inv.taxAmount, '₹0') }}</dd></div>
            <div class="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold dark:border-slate-800">
              <dt>Grand Total</dt>
              <dd class="text-violet-600 dark:text-violet-400">{{ commerce.formatInr(inv.amount, '₹0') }}</dd>
            </div>
          </dl>

          @if (inv.status === 'pending' && inv.amount > 0) {
            <div class="rounded-xl border border-violet-200 bg-violet-50/70 p-4 space-y-3 dark:border-violet-900 dark:bg-violet-950/30">
              @if (razorpayKeyId()) {
                <p class="text-xs text-slate-700 dark:text-slate-200">
                  Complete online payment with Razorpay to unlock instant access.
                </p>
                <button type="button" (click)="payWithRazorpay()" [disabled]="paying()" class="btn-primary">
                  {{ paying() ? 'Opening Razorpay…' : 'Pay ' + commerce.formatInr(inv.amount) + ' with Razorpay' }}
                </button>
              } @else {
                <p class="text-xs font-semibold text-slate-800 dark:text-slate-100">Awaiting manual payment verification</p>
                <p class="text-xs text-slate-600 dark:text-slate-300">
                  Share invoice <strong>{{ inv.invoiceNumber }}</strong> with an administrator to approve your order in
                  Admin Studio → Orders &amp; Refunds, or configure <code>RAZORPAY_KEY_ID</code> / <code>RAZORPAY_KEY_SECRET</code> in <code>.env</code>.
                </p>
              }
            </div>
          } @else if (inv.status === 'paid') {
            <div class="flex justify-end">
              <a routerLink="/my-learning" class="btn-primary !text-xs">Go to My Learning →</a>
            </div>
          }
        </div>
      }
    </section>
  `,
})
export class OrderDetailComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly invoice = signal<any | null>(null);
  readonly razorpayKeyId = signal<string | null>(null);
  readonly paying = signal(false);
  readonly notice = signal('');
  readonly error = signal('');
  private orderId = 0;

  async ngOnInit(): Promise<void> {
    this.orderId = Number(this.route.snapshot.paramMap.get('id') || 0);
    if (!this.orderId) {
      await this.router.navigate(['/orders']);
      return;
    }
    await this.load();
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      const res = await this.commerce.getOrderDetail(this.orderId);
      this.invoice.set(res.invoice);
      this.razorpayKeyId.set(res.razorpayKeyId ?? null);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load invoice.'));
    }
  }

  async downloadPdf(): Promise<void> {
    try {
      const blob = await this.commerce.downloadInvoicePdf(this.orderId);
      this.commerce.saveBlob(blob, `${this.invoice()?.invoiceNumber || 'invoice'}.pdf`);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to download invoice PDF.'));
    }
  }

  async payWithRazorpay(): Promise<void> {
    this.paying.set(true);
    this.error.set('');
    this.notice.set('');
    try {
      const prepared = await this.commerce.prepareRazorpay(this.orderId);
      await this.commerce.loadRazorpayScript();
      const inv = this.invoice();
      const rzp = new window.Razorpay!({
        key: prepared.keyId,
        amount: prepared.amount,
        currency: prepared.currency,
        name: inv?.sellerName || 'Lokshala LMS',
        description: `Invoice ${prepared.invoiceNumber}`,
        order_id: prepared.providerOrderId,
        prefill: { name: inv?.buyerName, email: inv?.buyerEmail },
        handler: async (resp: { razorpay_payment_id: string; razorpay_signature: string }) => {
          try {
            const done = await this.commerce.confirmRazorpay(
              this.orderId,
              resp.razorpay_payment_id,
              resp.razorpay_signature,
            );
            this.notice.set(done.message || 'Payment verified!');
            await this.load();
          } catch (err) {
            this.error.set(extractApiError(err, 'Payment confirmation failed.'));
          } finally {
            this.paying.set(false);
          }
        },
        modal: { ondismiss: () => this.paying.set(false) },
      });
      rzp.open();
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to start Razorpay checkout.'));
      this.paying.set(false);
    }
  }
}
