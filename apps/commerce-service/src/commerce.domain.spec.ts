import { describe, expect, it } from 'vitest';
import {
  allocateBundleLineItems,
  allocateCartLineItems,
  calculateDiscount,
  calculateTax,
  doesPlanCoverCourse,
  formatInvoiceNumber,
  hmacSha256Hex,
  isSubscriptionAccessible,
  safeEqualString,
  splitInstructorRevenue,
} from './domain/commerce.helpers';

describe('commerce domain helpers', () => {
  it('clamps percent and fixed coupon discounts cleanly', () => {
    expect(calculateDiscount({ type: 'percent', value: 15 }, 199_900)).toBe(29_985);
    expect(calculateDiscount({ type: 'percent', value: 150 }, 50_000)).toBe(50_000);
    expect(calculateDiscount({ type: 'fixed', value: 75_000 }, 50_000)).toBe(50_000);
  });

  it('allocates global fixed cart discounts pro-rata without losing remainder paise', () => {
    const res = allocateCartLineItems(
      [
        { id: 1, effectivePrice: 100_000 },
        { id: 2, effectivePrice: 100_000 },
        { id: 3, effectivePrice: 100_000 },
      ],
      { type: 'fixed', value: 100, courseId: null },
      true,
      18,
    );
    expect(res.subtotalAmount).toBe(300_000);
    expect(res.discountAmount).toBe(100);
    expect(res.items.map((i) => i.discountAmount)).toEqual([33, 33, 34]);
    expect(res.taxRate).toBe(18);
    expect(res.amount).toBe(res.subtotalAmount - res.discountAmount + res.taxAmount);
  });

  it('scopes course-specific coupons only to the target course in cart', () => {
    const res = allocateCartLineItems(
      [
        { id: 10, effectivePrice: 100_000 },
        { id: 20, effectivePrice: 200_000 },
      ],
      { type: 'percent', value: 50, courseId: 10 },
      false,
      18,
    );
    expect(res.items[0].discountAmount).toBe(50_000);
    expect(res.items[1].discountAmount).toBe(0);
    expect(res.amount).toBe(250_000);
  });

  it('splits bundle pricing and GST evenly with remainder on final course line', () => {
    const res = allocateBundleLineItems(10_000, [1, 2, 3], { type: 'percent', value: 10 }, true, 18);
    expect(res.subtotalAmount).toBe(10_000);
    expect(res.discountAmount).toBe(1_000);
    expect(res.taxAmount).toBe(calculateTax(9_000, true, 18).amount);
    expect(res.items.reduce((s, i) => s + i.unitPrice, 0)).toBe(10_000);
    expect(res.items.reduce((s, i) => s + i.totalAmount, 0)).toBe(res.amount);
  });

  it('splits net instructor revenue across co-instructors preserving every paise', () => {
    const splits = splitInstructorRevenue(10_000, [1, 2, 3, 2], (id) => (id === 1 ? 80 : 70));
    expect(splits).toHaveLength(3);
    expect(splits.reduce((s, x) => s + x.grossAmount, 0)).toBe(10_000);
    expect(splits[0].grossAmount).toBe(3_333);
    expect(splits[2].grossAmount).toBe(3_334);
    for (const s of splits) {
      expect(s.instructorAmount + s.platformFee).toBe(s.grossAmount);
    }
  });

  it('evaluates subscription accessibility and course scope matching', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    const future = new Date('2026-12-20T10:00:00Z');
    const past = new Date('2026-12-01T10:00:00Z');

    expect(isSubscriptionAccessible({ status: 'active', currentPeriodEnd: future, trialEndsAt: null }, now)).toBe(true);
    expect(isSubscriptionAccessible({ status: 'cancelled', currentPeriodEnd: future, trialEndsAt: null }, now)).toBe(true);
    expect(isSubscriptionAccessible({ status: 'cancelled', currentPeriodEnd: past, trialEndsAt: null }, now)).toBe(false);
    expect(isSubscriptionAccessible({ status: 'trialing', currentPeriodEnd: past, trialEndsAt: future }, now)).toBe(true);
    expect(isSubscriptionAccessible({ status: 'past_due', currentPeriodEnd: future, trialEndsAt: null }, now)).toBe(false);

    expect(doesPlanCoverCourse({ scope: 'all', categoryId: null, courseIds: [] }, { id: 5, categoryId: 2 })).toBe(true);
    expect(doesPlanCoverCourse({ scope: 'category', categoryId: 2, courseIds: [] }, { id: 5, categoryId: 1, categoryIds: [2, 3] })).toBe(true);
    expect(doesPlanCoverCourse({ scope: 'selected', categoryId: null, courseIds: [5, 8] }, { id: 7, categoryId: 2 })).toBe(false);
  });

  it('formats invoice numbers and checks HMAC-SHA256 signatures in constant time', () => {
    expect(formatInvoiceNumber(42, new Date('2026-12-10T00:00:00Z'))).toBe('INV-202612-00042');
    const sig = hmacSha256Hex('order_123|pay_456', 'secret_key');
    expect(safeEqualString(sig, sig)).toBe(true);
    expect(safeEqualString(sig, '0'.repeat(sig.length))).toBe(false);
  });
});
