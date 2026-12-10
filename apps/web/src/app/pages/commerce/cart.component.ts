import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { extractApiError } from '../../core/guards/auth.guards';
import { CommerceApi } from '../../core/services/commerce.api';

@Component({
  selector: 'app-cart-page',
  imports: [FormsModule, RouterLink],
  template: `
    <section class="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="eyebrow">Checkout</p>
          <h1 class="mt-1 text-3xl font-bold tracking-[-0.03em] text-slate-900 dark:text-white">
            Your Cart ({{ cart()?.count ?? 0 }})
          </h1>
        </div>
        <div class="flex gap-2">
          <a routerLink="/catalog" class="btn-secondary !text-xs">Browse courses</a>
          @if ((cart()?.count ?? 0) > 0) {
            <button type="button" (click)="clear()" class="btn-danger">Clear cart</button>
          }
        </div>
      </div>

      @if (error()) {
        <div class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
          {{ error() }}
        </div>
      }

      @if (loading()) {
        <p class="text-sm text-slate-500">Loading cart…</p>
      } @else if (cart(); as c) {
        @if (c.items.length === 0) {
          <div class="panel space-y-3 py-12 text-center">
            <p class="text-sm font-semibold text-slate-800 dark:text-slate-100">Your cart is empty.</p>
            <p class="text-xs text-slate-500">Explore our courses or save with curated bundles.</p>
            <div class="flex justify-center gap-2 pt-2">
              <a routerLink="/catalog" class="btn-primary !text-xs">Explore Catalog</a>
              <a routerLink="/bundles" class="btn-secondary !text-xs">View Bundles</a>
            </div>
          </div>
        } @else {
          <div class="grid gap-6 lg:grid-cols-3">
            <div class="space-y-3 lg:col-span-2">
              @for (item of c.items; track item.courseId) {
                <div class="panel flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <a [routerLink]="['/courses', item.slug]" class="font-bold text-slate-900 hover:text-violet-600 dark:text-white">
                      {{ item.title }}
                    </a>
                    <p class="mt-1 text-xs capitalize text-slate-500">{{ item.level }}</p>
                    @if (item.alreadyEnrolled) {
                      <span class="badge badge-ok mt-1.5">Already enrolled (skipped at checkout)</span>
                    }
                  </div>
                  <div class="flex items-center gap-4">
                    <div class="text-right">
                      <p class="text-sm font-bold text-slate-900 dark:text-white">{{ commerce.formatInr(item.effectivePrice) }}</p>
                      @if (item.onSale) {
                        <p class="text-[11px] text-slate-400 line-through">{{ commerce.formatInr(item.price) }}</p>
                      }
                    </div>
                    <button type="button" (click)="remove(item.courseId)" class="btn-danger">Remove</button>
                  </div>
                </div>
              }
            </div>

            <aside class="panel h-fit space-y-4">
              <h2 class="text-base font-bold text-slate-900 dark:text-white">Order Summary</h2>

              <form (ngSubmit)="load()" class="flex gap-2">
                <input
                  type="text"
                  [(ngModel)]="couponInput"
                  name="coupon"
                  placeholder="Coupon code"
                  class="flex-1 uppercase !py-1.5 !text-xs"
                />
                <button type="submit" class="btn-secondary !py-1.5 !text-xs">Apply</button>
              </form>
              @if (c.coupon) {
                <p class="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  Applied <strong>{{ c.coupon.code }}</strong>
                  ({{ c.coupon.type === 'percent' ? c.coupon.value + '% off' : commerce.formatInr(c.coupon.value) + ' off' }})
                </p>
              }
              @if (c.couponError) {
                <p class="text-xs text-rose-600">{{ c.couponError }}</p>
              }

              <dl class="space-y-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
                <div class="flex justify-between">
                  <dt class="text-slate-500">Subtotal</dt>
                  <dd class="font-medium">{{ commerce.formatInr(c.pricing.subtotalAmount, '₹0') }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">Discount</dt>
                  <dd class="font-medium text-emerald-600">-{{ commerce.formatInr(c.pricing.discountAmount, '₹0') }}</dd>
                </div>
                <div class="flex justify-between">
                  <dt class="text-slate-500">GST ({{ c.pricing.taxRate }}%)</dt>
                  <dd class="font-medium">{{ commerce.formatInr(c.pricing.taxAmount, '₹0') }}</dd>
                </div>
                <div class="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold dark:border-slate-800">
                  <dt>Total</dt>
                  <dd class="text-violet-600 dark:text-violet-400">{{ commerce.formatInr(c.pricing.amount, '₹0') }}</dd>
                </div>
              </dl>

              <button type="button" (click)="checkout()" [disabled]="checkingOut()" class="btn-primary w-full">
                {{ checkingOut() ? 'Processing…' : c.pricing.amount === 0 ? 'Complete Enrollment' : 'Proceed to Checkout' }}
              </button>
              <p class="text-[11px] text-slate-500">
                @if (c.paymentOptions?.razorpayEnabled) {
                  Pay securely via Razorpay UPI / Cards / NetBanking on the next step.
                } @else {
                  Creates a GST tax invoice order pending manual approval by an administrator.
                }
              </p>
            </aside>
          </div>
        }
      }
    </section>
  `,
})
export class CartComponent implements OnInit {
  readonly commerce = inject(CommerceApi);
  private readonly router = inject(Router);

  readonly cart = signal<any | null>(null);
  readonly loading = signal(false);
  readonly checkingOut = signal(false);
  readonly error = signal('');
  couponInput = '';

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      this.cart.set(await this.commerce.getCart(this.couponInput));
    } catch (err) {
      this.error.set(extractApiError(err, 'Unable to load cart.'));
    } finally {
      this.loading.set(false);
    }
  }

  async remove(courseId: number): Promise<void> {
    await this.commerce.removeFromCart(courseId);
    await this.load();
  }

  async clear(): Promise<void> {
    await this.commerce.clearCart();
    await this.load();
  }

  async checkout(): Promise<void> {
    this.checkingOut.set(true);
    this.error.set('');
    try {
      const applied = this.cart()?.coupon?.code ?? '';
      const res = await this.commerce.checkoutCart(applied);
      if (res.order?.id) {
        await this.router.navigate(['/orders', res.order.id]);
      } else {
        await this.router.navigate(['/my-learning']);
      }
    } catch (err) {
      this.error.set(extractApiError(err, 'Checkout failed.'));
    } finally {
      this.checkingOut.set(false);
    }
  }
}
