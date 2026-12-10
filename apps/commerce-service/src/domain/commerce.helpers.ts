import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { DomainException } from '@lokshala/common';
import type { ActorContext, JsonPayload } from '@lokshala/contracts';

export function normalizeActor(actor?: Partial<ActorContext>): ActorContext {
  const userId = Number(actor?.userId ?? 0);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw DomainException.unauthenticated('Authentication required.');
  }
  return { userId, canManageAll: Boolean(actor?.canManageAll) };
}

export function parseJsonPayload<T = Record<string, unknown>>(json?: string): T {
  if (!json || !json.trim()) return {} as T;
  try {
    return JSON.parse(json) as T;
  } catch {
    throw DomainException.invalidArgument('Invalid JSON payload.');
  }
}

export function toJsonPayload(value: unknown): JsonPayload {
  return {
    json: JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? Number(v) : v)),
  };
}

export function slugify(input: string, fallback = 'item'): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
  return base || fallback;
}

export function parseOptionalDate(value: unknown, field: string): Date | null {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) {
    throw DomainException.invalidArgument(`Invalid date value for ${field}.`);
  }
  return parsed;
}

export function formatInvoiceNumber(orderId: number, now = new Date()): string {
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  return `INV-${ym}-${String(orderId).padStart(5, '0')}`;
}

export interface DiscountSpec {
  type: 'percent' | 'fixed' | string;
  value: number;
  courseId: number | null;
}

export function calculateDiscount(coupon: Pick<DiscountSpec, 'type' | 'value'>, eligibleTotal: number): number {
  const safeTotal = Math.max(0, Math.trunc(eligibleTotal));
  const raw =
    coupon.type === 'percent'
      ? Math.floor((safeTotal * Math.max(0, Math.min(100, coupon.value))) / 100)
      : Math.max(0, Math.trunc(coupon.value));
  return Math.min(safeTotal, Math.max(0, raw));
}

export function calculateTax(
  netPaise: number,
  gstEnabled: boolean,
  gstRatePercent: number,
): { rate: number; amount: number; total: number } {
  const safeNet = Math.max(0, Math.trunc(netPaise));
  const rate = gstEnabled && gstRatePercent > 0 ? Math.min(50, Math.trunc(gstRatePercent)) : 0;
  if (rate <= 0 || safeNet <= 0) {
    return { rate: 0, amount: 0, total: safeNet };
  }
  const amount = Math.round((safeNet * rate) / 100);
  return { rate, amount, total: safeNet + amount };
}

export interface AllocatedLineItem {
  courseId: number;
  unitPrice: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export interface OrderPricingBreakdown {
  subtotalAmount: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  amount: number;
  items: AllocatedLineItem[];
}

export function allocateCartLineItems(
  courses: Array<{ id: number; effectivePrice: number }>,
  coupon: DiscountSpec | null,
  gstEnabled: boolean,
  gstRatePercent: number,
): OrderPricingBreakdown {
  const eligibleIds = new Set(
    coupon && coupon.courseId ? [coupon.courseId] : courses.map((c) => c.id),
  );
  const eligibleCourses = courses.filter((c) => eligibleIds.has(c.id));
  const eligibleTotal = eligibleCourses.reduce((sum, c) => sum + Math.max(0, Math.trunc(c.effectivePrice)), 0);
  const totalDiscount = coupon ? calculateDiscount(coupon, eligibleTotal) : 0;

  let subtotal = 0;
  let remainingDiscount = totalDiscount;
  let eligibleSeen = 0;
  const items: AllocatedLineItem[] = [];

  for (const course of courses) {
    const unitPrice = Math.max(0, Math.trunc(course.effectivePrice));
    subtotal += unitPrice;
    let itemDiscount = 0;
    if (totalDiscount > 0 && eligibleIds.has(course.id)) {
      eligibleSeen++;
      if (eligibleSeen === eligibleCourses.length) {
        itemDiscount = Math.min(unitPrice, remainingDiscount);
      } else {
        itemDiscount =
          eligibleTotal > 0 ? Math.min(unitPrice, Math.floor((totalDiscount * unitPrice) / eligibleTotal)) : 0;
      }
      remainingDiscount = Math.max(0, remainingDiscount - itemDiscount);
    }
    const net = Math.max(0, unitPrice - itemDiscount);
    const tax = calculateTax(net, gstEnabled, gstRatePercent);
    items.push({
      courseId: course.id,
      unitPrice,
      discountAmount: itemDiscount,
      taxAmount: tax.amount,
      totalAmount: tax.total,
    });
  }

  const discountAmount = items.reduce((sum, i) => sum + i.discountAmount, 0);
  const taxAmount = items.reduce((sum, i) => sum + i.taxAmount, 0);
  const amount = items.reduce((sum, i) => sum + i.totalAmount, 0);
  const taxRate = gstEnabled && taxAmount > 0 ? Math.min(50, Math.trunc(gstRatePercent)) : 0;

  return { subtotalAmount: subtotal, discountAmount, taxRate, taxAmount, amount, items };
}

export function allocateBundleLineItems(
  bundlePrice: number,
  courseIds: number[],
  coupon: Pick<DiscountSpec, 'type' | 'value'> | null,
  gstEnabled: boolean,
  gstRatePercent: number,
): OrderPricingBreakdown {
  const safePrice = Math.max(0, Math.trunc(bundlePrice));
  const discount = coupon ? calculateDiscount(coupon, safePrice) : 0;
  const net = Math.max(0, safePrice - discount);
  const tax = calculateTax(net, gstEnabled, gstRatePercent);

  const uniqueCourseIds = [...new Set(courseIds)];
  const count = uniqueCourseIds.length;
  const items: AllocatedLineItem[] = [];
  if (count > 0) {
    let remSub = safePrice;
    let remDisc = discount;
    let remTax = tax.amount;
    uniqueCourseIds.forEach((courseId, idx) => {
      const last = idx === count - 1;
      const unitPrice = last ? remSub : Math.floor(safePrice / count);
      const discountAmount = last ? remDisc : Math.floor(discount / count);
      const taxAmount = last ? remTax : Math.floor(tax.amount / count);
      remSub = Math.max(0, remSub - unitPrice);
      remDisc = Math.max(0, remDisc - discountAmount);
      remTax = Math.max(0, remTax - taxAmount);
      items.push({
        courseId,
        unitPrice,
        discountAmount,
        taxAmount,
        totalAmount: Math.max(0, unitPrice - discountAmount) + taxAmount,
      });
    });
  }

  return {
    subtotalAmount: safePrice,
    discountAmount: discount,
    taxRate: tax.rate,
    taxAmount: tax.amount,
    amount: tax.total,
    items,
  };
}

export interface RevenueSplit {
  instructorId: number;
  grossAmount: number;
  commissionRate: number;
  instructorAmount: number;
  platformFee: number;
}

export function splitInstructorRevenue(
  netCourseRevenue: number,
  instructorIds: number[],
  rateForInstructor: (instructorId: number) => number,
): RevenueSplit[] {
  const safeNet = Math.max(0, Math.trunc(netCourseRevenue));
  const unique = [...new Set(instructorIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (safeNet <= 0 || unique.length === 0) return [];

  let remaining = safeNet;
  return unique.map((instructorId, idx) => {
    const grossAmount = idx === unique.length - 1 ? remaining : Math.floor(safeNet / unique.length);
    remaining = Math.max(0, remaining - grossAmount);
    const commissionRate = Math.max(0, Math.min(100, Math.trunc(rateForInstructor(instructorId))));
    const instructorAmount = Math.floor((grossAmount * commissionRate) / 100);
    return {
      instructorId,
      grossAmount,
      commissionRate,
      instructorAmount,
      platformFee: Math.max(0, grossAmount - instructorAmount),
    };
  });
}

export function periodMonthsForInterval(interval: string): number {
  if (interval === 'yearly') return 12;
  if (interval === 'quarterly') return 3;
  if (interval === 'lifetime') return 1200;
  return 1;
}

export function addMonths(base: Date, months: number): Date {
  const next = new Date(base.getTime());
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

export function isSubscriptionAccessible(
  sub: { status: string; currentPeriodEnd: Date | null; trialEndsAt: Date | null },
  now = new Date(),
): boolean {
  if (sub.status === 'active') {
    return !sub.currentPeriodEnd || sub.currentPeriodEnd.getTime() > now.getTime();
  }
  if (sub.status === 'trialing') {
    const end = sub.trialEndsAt ?? sub.currentPeriodEnd;
    return !end || end.getTime() > now.getTime();
  }
  if (sub.status === 'cancelled') {
    return Boolean(sub.currentPeriodEnd && sub.currentPeriodEnd.getTime() > now.getTime());
  }
  return false;
}

export function doesPlanCoverCourse(
  plan: { scope: string; categoryId: number | null; courseIds: number[] },
  course: { id: number; categoryId: number | null; categoryIds?: number[] },
): boolean {
  if (plan.scope === 'all') return true;
  if (plan.scope === 'category' && plan.categoryId) {
    if (course.categoryId === plan.categoryId) return true;
    return Array.isArray(course.categoryIds) && course.categoryIds.includes(plan.categoryId);
  }
  if (plan.scope === 'selected') {
    return plan.courseIds.includes(course.id);
  }
  return false;
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function hmacSha256Hex(input: string, secret: string): string {
  return createHmac('sha256', secret).update(input, 'utf8').digest('hex');
}

export function safeEqualString(expected: string, actual: string): boolean {
  if (!expected || !actual) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
