import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-orders-list',
  imports: [RouterLink, DatePipe],
  template: `
    <section class="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="eyebrow">Billing History</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            My Orders &amp; Invoices
          </h1>
        </div>
        <a routerLink="/memberships" class="btn-secondary !text-xs">Manage Memberships</a>
      </div>

      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {{ error() }}
        </div>
      }

      @if (loading()) {
        <p class="text-sm text-slate-500">Loading orders…</p>
      } @else {
        <div class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Items</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (o of items(); track o.id) {
                  <tr>
                    <td class="font-mono text-xs font-semibold">{{ o.invoiceNumber }}</td>
                    <td>
                      <p class="font-semibold text-slate-900 dark:text-white">{{ o.summaryTitle }}</p>
                      <p class="text-[11px] uppercase text-slate-500">{{ o.gateway }}</p>
                    </td>
                    <td class="font-bold">{{ commerce.formatInr(o.amount, '₹0') }}</td>
                    <td>
                      <span class="badge" [class]="badgeFor(o.status)">{{ o.status }}</span>
                    </td>
                    <td class="text-xs text-slate-500">{{ o.createdAt | date: 'mediumDate' }}</td>
                    <td class="text-right">
                      <a [routerLink]="['/orders', o.id]" class="font-semibold text-violet-600 hover:underline">
                        {{ o.status === 'pending' ? 'Pay / View →' : 'Invoice →' }}
                      </a>
                    </td>
                  </tr>
                } @empty {
                  <tr>
                    <td colspan="6" class="py-10 text-center text-xs text-slate-500">
                      No orders yet. Browse the <a routerLink="/catalog" class="font-semibold text-violet-600 underline">catalog</a> to enroll.
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }
    </section>
  `,
})
export class OrdersListComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  readonly items = signal<any[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    try {
      const res = await this.commerce.listMyOrders();
      this.items.set(res.items ?? []);
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load your orders.'));
    } finally {
      this.loading.set(false);
    }
  }

  badgeFor(status: string): string {
    if (status === 'paid') return 'badge-ok';
    if (status === 'pending') return 'badge-warn';
    return 'badge-down';
  }
}
