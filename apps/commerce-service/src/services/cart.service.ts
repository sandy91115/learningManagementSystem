import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext } from '@lokshala/contracts';
import { allocateBundleLineItems, allocateCartLineItems } from '../domain/commerce.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';
import { CommerceConfigService } from './commerce-config.service';
import { CouponService } from './coupon.service';

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    private readonly configService: CommerceConfigService,
    private readonly coupons: CouponService,
  ) {}

  async getCart(actor: ActorContext, couponCode = '') {
    const rows = await this.prisma.cartItem.findMany({
      where: { userId: actor.userId },
      orderBy: { createdAt: 'desc' },
    });
    const courseMap = await this.remote.getCoursesByIds(rows.map((r) => r.courseId));
    const states = await this.remote.getUserCourseStates(actor.userId, rows.map((r) => r.courseId));
    const activeSet = new Set(states.activeCourseIds);
    const config = await this.configService.getConfig();

    const items = rows
      .map((row) => {
        const c = courseMap.get(row.courseId);
        if (!c || c.status !== 'published') return null;
        return {
          id: row.id,
          courseId: c.id,
          title: c.title,
          slug: c.slug,
          coverUrl: c.coverUrl,
          level: c.level,
          price: c.price,
          salePrice: c.salePrice,
          effectivePrice: c.effectivePrice,
          onSale: c.onSale,
          alreadyEnrolled: activeSet.has(c.id),
          addedAt: row.createdAt.toISOString(),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const paidItems = items.filter((i) => !i.alreadyEnrolled && i.effectivePrice > 0);
    let appliedCoupon: { code: string; type: string; value: number; courseId: number | null } | null = null;
    let couponError: string | null = null;

    if (couponCode.trim()) {
      try {
        const resolved = await this.coupons.resolveValidCoupon(
          couponCode,
          paidItems.map((i) => i.courseId),
        );
        if (resolved) {
          appliedCoupon = {
            code: resolved.code,
            type: resolved.type,
            value: resolved.value,
            courseId: resolved.courseId,
          };
        }
      } catch (err) {
        couponError = err instanceof Error ? err.message : 'Invalid coupon.';
      }
    }

    const pricing = allocateCartLineItems(
      paidItems.map((i) => ({ id: i.courseId, effectivePrice: i.effectivePrice })),
      appliedCoupon,
      config.gstEnabled,
      config.gstRatePercent,
    );

    return {
      count: items.length,
      items,
      coupon: appliedCoupon,
      couponError,
      pricing: {
        currency: config.currency,
        subtotalAmount: pricing.subtotalAmount,
        discountAmount: pricing.discountAmount,
        taxRate: pricing.taxRate,
        taxAmount: pricing.taxAmount,
        amount: pricing.amount,
      },
      paymentOptions: {
        razorpayEnabled: config.razorpayEnabled,
        razorpayKeyId: config.razorpayKeyId,
        manualPaymentsEnabled: config.manualPaymentsEnabled,
      },
    };
  }

  async addToCart(actor: ActorContext, courseId: number) {
    const course = await this.remote.getCourseDetail(courseId);
    if (course.status !== 'published') {
      throw DomainException.notFound('Published course not found.');
    }
    const states = await this.remote.getUserCourseStates(actor.userId, [courseId]);
    if (states.revokedCourseIds.includes(courseId)) {
      throw DomainException.permissionDenied('Your access to this course is unavailable. Contact support.');
    }
    if (states.activeCourseIds.includes(courseId) && !course.allowRepurchase) {
      throw DomainException.failedPrecondition('You are already enrolled in this course.');
    }

    await this.prisma.cartItem.upsert({
      where: { userId_courseId: { userId: actor.userId, courseId } },
      create: { userId: actor.userId, courseId },
      update: {},
    });
    const count = await this.prisma.cartItem.count({ where: { userId: actor.userId } });
    return { count, message: `"${course.title}" added to cart.` };
  }

  async removeFromCart(actor: ActorContext, courseId: number) {
    await this.prisma.cartItem.deleteMany({
      where: { userId: actor.userId, courseId },
    });
    const count = await this.prisma.cartItem.count({ where: { userId: actor.userId } });
    return { count, message: 'Removed from cart.' };
  }

  async clearCart(actor: ActorContext) {
    await this.prisma.cartItem.deleteMany({ where: { userId: actor.userId } });
    return { success: true, message: 'Cart cleared.' };
  }

  async previewCoupon(
    actor: ActorContext,
    input: { code: string; courseId?: number; bundleId?: number },
  ) {
    const config = await this.configService.getConfig();
    if (input.bundleId) {
      const bundle = await this.prisma.courseBundle.findFirst({
        where: { id: Number(input.bundleId), status: 'published', deletedAt: null },
        include: { courses: true },
      });
      if (!bundle) throw DomainException.notFound('Bundle not found.');
      const coupon = await this.coupons.resolveValidCoupon(input.code, [], this.prisma, true);
      const pricing = allocateBundleLineItems(
        bundle.price,
        bundle.courses.map((c) => c.courseId),
        coupon,
        config.gstEnabled,
        config.gstRatePercent,
      );
      return { coupon: coupon ? { code: coupon.code, type: coupon.type, value: coupon.value } : null, pricing };
    }

    if (input.courseId) {
      const course = await this.remote.getCourseDetail(Number(input.courseId));
      if (course.status !== 'published') throw DomainException.notFound('Course not found.');
      const coupon = await this.coupons.resolveValidCoupon(input.code, [course.id]);
      const pricing = allocateCartLineItems(
        [{ id: course.id, effectivePrice: course.effectivePrice }],
        coupon,
        config.gstEnabled,
        config.gstRatePercent,
      );
      return { coupon: coupon ? { code: coupon.code, type: coupon.type, value: coupon.value } : null, pricing };
    }

    const cart = await this.getCart(actor, input.code);
    if (cart.couponError) throw DomainException.invalidArgument(cart.couponError);
    return { coupon: cart.coupon, pricing: cart.pricing };
  }
}
