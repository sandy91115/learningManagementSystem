import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IEventBusPort } from '@lokshala/common';
import {
  EVENT_ROUTING_KEYS,
  type ActorContext,
  type InvoiceDocumentDto,
} from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  allocateBundleLineItems,
  allocateCartLineItems,
  formatInvoiceNumber,
  safeEqualString,
  sha256Hex,
} from '../domain/commerce.helpers';
import {
  PAYMENT_GATEWAY_TOKEN,
  type GatewayPaymentEntity,
  type GatewayRefundEntity,
  type IPaymentGatewayPort,
} from '../domain/payment-gateway.port';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';
import { BundleService } from './bundle.service';
import { CommerceConfigService } from './commerce-config.service';
import { CouponService } from './coupon.service';
import { EarningsService } from './earnings.service';
import { MembershipService } from './membership.service';

const MAX_WEBHOOK_BYTES = 262_144;

@Injectable()
export class OrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    private readonly configService: CommerceConfigService,
    private readonly coupons: CouponService,
    private readonly bundles: BundleService,
    private readonly memberships: MembershipService,
    private readonly earnings: EarningsService,
    @Inject(PAYMENT_GATEWAY_TOKEN) private readonly gateway: IPaymentGatewayPort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async createCourseOrder(
    actor: ActorContext,
    courseId: number,
    input: { couponCode?: string; repurchaseAction?: string },
  ) {
    const course = await this.remote.getCourseDetail(courseId);
    if (course.status !== 'published') throw DomainException.notFound('Published course not found.');

    const states = await this.remote.getUserCourseStates(actor.userId, [
      course.id,
      ...course.prerequisites.map((p) => p.id),
    ]);
    const existing = states.enrollments.find((e) => e.courseId === course.id);
    let repurchaseAction: string | null = null;

    if (existing) {
      if (existing.status === 'revoked') {
        throw DomainException.permissionDenied('Your course access is unavailable. Contact support.');
      }
      const expired =
        course.blockContentAfterExpiry &&
        Boolean(existing.expiresAt && new Date(existing.expiresAt).getTime() < Date.now());
      const completionBlocked = course.blockAfterCompletion && Boolean(existing.completedAt);
      if (!expired && !completionBlocked) {
        return { enrolled: true, order: null, message: 'You are already enrolled in this course.' };
      }
      if (!course.allowRepurchase || course.offlineCourse || course.effectivePrice <= 0) {
        throw DomainException.permissionDenied('This course is blocked and cannot be repurchased.');
      }
      const chosen = course.repurchaseAction === 'choose' ? input.repurchaseAction : course.repurchaseAction;
      if (chosen !== 'reset' && chosen !== 'keep') {
        throw DomainException.invalidArgument('Choose whether to reset or keep your previous progress.');
      }
      repurchaseAction = chosen;
    } else if (course.prerequisites.length > 0) {
      const doneSet = new Set(states.completedCourseIds);
      const missing = course.prerequisites.filter((p) => !doneSet.has(p.id));
      if (missing.length > 0) {
        throw DomainException.failedPrecondition(
          `Complete prerequisite course(s) first: ${missing.map((m) => m.title).join(', ')}.`,
        );
      }
    }

    if (course.effectivePrice <= 0) {
      await this.remote.provisionEnrollments({ userId: actor.userId, courseIds: [course.id] });
      return { enrolled: true, order: null, message: `Enrolled in "${course.title}".` };
    }

    if (!existing) {
      const activeSub = await this.memberships.activeSubscriptionForCourse(actor.userId, {
        id: course.id,
        categoryId: course.categoryId,
        categoryIds: course.categories.map((c) => c.id),
      });
      if (activeSub) {
        await this.remote.provisionEnrollments({
          userId: actor.userId,
          courseIds: [course.id],
          expiresAt: activeSub.currentPeriodEnd?.toISOString() ?? null,
        });
        return {
          enrolled: true,
          order: null,
          message: `Enrolled in "${course.title}" via your ${activeSub.plan.name} membership.`,
        };
      }
    }

    const config = await this.configService.getConfig();
    if (!config.manualPaymentsEnabled && !config.razorpayEnabled) {
      throw DomainException.failedPrecondition('Paid course checkout is temporarily unavailable.');
    }

    const pending = await this.prisma.order.findFirst({
      where: { userId: actor.userId, courseId: course.id, bundleId: null, status: 'pending' },
      include: { items: true },
      orderBy: { id: 'desc' },
    });
    if (pending && pending.items.length <= 1) {
      return {
        enrolled: false,
        order: await this.buildOrderSummary(pending.id),
        message: 'Resuming existing pending order.',
      };
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const coupon = await this.coupons.resolveValidCoupon(input.couponCode, [course.id], tx);
      const pricing = allocateCartLineItems(
        [{ id: course.id, effectivePrice: course.effectivePrice }],
        coupon,
        config.gstEnabled,
        config.gstRatePercent,
      );
      const order = await tx.order.create({
        data: {
          userId: actor.userId,
          courseId: course.id,
          couponId: coupon?.id ?? null,
          subtotalAmount: pricing.subtotalAmount,
          discountAmount: pricing.discountAmount,
          taxRate: pricing.taxRate,
          taxAmount: pricing.taxAmount,
          amount: pricing.amount,
          currency: config.currency,
          status: pricing.amount === 0 ? 'paid' : 'pending',
          gateway: pricing.amount === 0 ? 'coupon' : config.razorpayEnabled ? 'razorpay' : 'manual',
          reference: pricing.amount === 0 ? 'Full discount' : null,
          repurchaseAction,
          paidAt: pricing.amount === 0 ? new Date() : null,
          items: { create: pricing.items },
        },
      });
      return tx.order.update({
        where: { id: order.id },
        data: { invoiceNumber: formatInvoiceNumber(order.id) },
      });
    });

    if (created.status === 'paid') {
      await this.finalizePaidOrder(created.id);
      return {
        enrolled: true,
        order: await this.buildOrderSummary(created.id),
        message: 'Coupon covered 100%! Course unlocked.',
      };
    }

    return {
      enrolled: false,
      order: await this.buildOrderSummary(created.id),
      message: `Order ${created.invoiceNumber} created.`,
    };
  }

  async checkoutCart(actor: ActorContext, input: { couponCode?: string }) {
    const cartRows = await this.prisma.cartItem.findMany({ where: { userId: actor.userId } });
    if (cartRows.length === 0) throw DomainException.invalidArgument('Your cart is empty.');

    const courseIds = cartRows.map((r) => r.courseId);
    const [courseMap, states, config] = await Promise.all([
      this.remote.getCoursesByIds(courseIds),
      this.remote.getUserCourseStates(actor.userId, courseIds),
      this.configService.getConfig(),
    ]);

    const freeIds: number[] = [];
    const paidCourses: Array<{ id: number; effectivePrice: number }> = [];
    const activeSet = new Set(states.activeCourseIds);
    const revokedSet = new Set(states.revokedCourseIds);

    for (const row of cartRows) {
      const c = courseMap.get(row.courseId);
      if (!c || c.status !== 'published') {
        throw DomainException.invalidArgument('One or more courses in your cart are unavailable.');
      }
      if (revokedSet.has(c.id)) {
        throw DomainException.permissionDenied(`Your access to "${c.title}" is unavailable.`);
      }
      if (activeSet.has(c.id)) continue;
      if (c.effectivePrice <= 0) {
        freeIds.push(c.id);
      } else {
        paidCourses.push({ id: c.id, effectivePrice: c.effectivePrice });
      }
    }

    if (freeIds.length > 0) {
      await this.remote.provisionEnrollments({ userId: actor.userId, courseIds: freeIds });
    }
    if (paidCourses.length === 0) {
      await this.prisma.cartItem.deleteMany({ where: { userId: actor.userId } });
      return { enrolled: true, order: null, message: 'All eligible free courses have been unlocked!' };
    }

    if (!config.manualPaymentsEnabled && !config.razorpayEnabled) {
      throw DomainException.failedPrecondition('Checkout for paid courses is temporarily unavailable.');
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const coupon = await this.coupons.resolveValidCoupon(
        input.couponCode,
        paidCourses.map((c) => c.id),
        tx,
      );
      const pricing = allocateCartLineItems(paidCourses, coupon, config.gstEnabled, config.gstRatePercent);
      const order = await tx.order.create({
        data: {
          userId: actor.userId,
          courseId: paidCourses[0].id,
          couponId: coupon?.id ?? null,
          subtotalAmount: pricing.subtotalAmount,
          discountAmount: pricing.discountAmount,
          taxRate: pricing.taxRate,
          taxAmount: pricing.taxAmount,
          amount: pricing.amount,
          currency: config.currency,
          status: pricing.amount === 0 ? 'paid' : 'pending',
          gateway: pricing.amount === 0 ? 'coupon' : config.razorpayEnabled ? 'razorpay' : 'manual',
          reference: pricing.amount === 0 ? 'Full discount' : null,
          paidAt: pricing.amount === 0 ? new Date() : null,
          items: { create: pricing.items },
        },
      });
      await tx.cartItem.deleteMany({ where: { userId: actor.userId } });
      return tx.order.update({
        where: { id: order.id },
        data: { invoiceNumber: formatInvoiceNumber(order.id) },
      });
    });

    if (created.status === 'paid') {
      await this.finalizePaidOrder(created.id);
      return {
        enrolled: true,
        order: await this.buildOrderSummary(created.id),
        message: 'Order paid via full coupon discount. Courses unlocked!',
      };
    }

    return {
      enrolled: false,
      order: await this.buildOrderSummary(created.id),
      message: `Order ${created.invoiceNumber} created.`,
    };
  }

  async createBundleOrder(actor: ActorContext, bundleId: number, input: { couponCode?: string }) {
    const bundle = await this.prisma.courseBundle.findFirst({
      where: { id: bundleId, status: 'published', deletedAt: null },
      include: { courses: { orderBy: { position: 'asc' } } },
    });
    if (!bundle) throw DomainException.notFound('Published bundle not found.');

    const courseIds = bundle.courses.map((c) => c.courseId);
    const courseMap = await this.remote.getCoursesByIds(courseIds);
    const publishedIds = courseIds.filter((id) => courseMap.get(id)?.status === 'published');
    if (publishedIds.length === 0) {
      throw DomainException.failedPrecondition('This bundle does not contain any published courses yet.');
    }

    const existing = await this.prisma.bundleEnrollment.findUnique({
      where: { userId_bundleId: { userId: actor.userId, bundleId } },
    });
    if (existing?.status === 'revoked') {
      throw DomainException.permissionDenied('Your access to this bundle is unavailable.');
    }
    if (existing?.status === 'active' && (!existing.expiresAt || existing.expiresAt.getTime() > Date.now())) {
      return { enrolled: true, order: null, message: 'You already own this bundle.' };
    }

    if (bundle.price <= 0) {
      const granted = await this.bundles.grantBundle(actor.userId, bundle.id);
      await this.remote.provisionEnrollments({
        userId: actor.userId,
        courseIds: granted.publishedCourseIds,
        expiresAt: granted.expiresAt?.toISOString() ?? null,
      });
      return { enrolled: true, order: null, message: `Bundle "${bundle.title}" unlocked!` };
    }

    const config = await this.configService.getConfig();
    if (!config.manualPaymentsEnabled && !config.razorpayEnabled) {
      throw DomainException.failedPrecondition('Checkout for paid bundles is temporarily unavailable.');
    }

    const pending = await this.prisma.order.findFirst({
      where: { userId: actor.userId, bundleId: bundle.id, status: 'pending' },
      orderBy: { id: 'desc' },
    });
    if (pending) {
      return {
        enrolled: false,
        order: await this.buildOrderSummary(pending.id),
        message: 'Resuming existing pending bundle order.',
      };
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const coupon = await this.coupons.resolveValidCoupon(input.couponCode, [], tx, true);
      const pricing = allocateBundleLineItems(
        bundle.price,
        publishedIds,
        coupon,
        config.gstEnabled,
        config.gstRatePercent,
      );
      const order = await tx.order.create({
        data: {
          userId: actor.userId,
          courseId: publishedIds[0],
          bundleId: bundle.id,
          couponId: coupon?.id ?? null,
          subtotalAmount: pricing.subtotalAmount,
          discountAmount: pricing.discountAmount,
          taxRate: pricing.taxRate,
          taxAmount: pricing.taxAmount,
          amount: pricing.amount,
          currency: config.currency,
          status: pricing.amount === 0 ? 'paid' : 'pending',
          gateway: pricing.amount === 0 ? 'coupon' : config.razorpayEnabled ? 'razorpay' : 'manual',
          reference: pricing.amount === 0 ? 'Full discount' : null,
          paidAt: pricing.amount === 0 ? new Date() : null,
          items: { create: pricing.items },
        },
      });
      return tx.order.update({
        where: { id: order.id },
        data: { invoiceNumber: formatInvoiceNumber(order.id) },
      });
    });

    if (created.status === 'paid') {
      await this.finalizePaidOrder(created.id);
      return {
        enrolled: true,
        order: await this.buildOrderSummary(created.id),
        message: 'Coupon covered 100%! Bundle unlocked.',
      };
    }

    return {
      enrolled: false,
      order: await this.buildOrderSummary(created.id),
      message: `Bundle order ${created.invoiceNumber} created.`,
    };
  }

  async listMyOrders(actor: ActorContext) {
    const rows = await this.prisma.order.findMany({
      where: { userId: actor.userId },
      include: { items: true, bundle: { select: { title: true, slug: true } }, coupon: { select: { code: true } } },
      orderBy: { id: 'desc' },
      take: 100,
    });
    const courseIds = rows.flatMap((r) => [
      ...(r.courseId ? [r.courseId] : []),
      ...r.items.map((i) => i.courseId),
    ]);
    const courseMap = await this.remote.getCoursesByIds(courseIds);
    const config = await this.configService.getConfig();

    return {
      items: rows.map((r) => ({
        id: r.id,
        invoiceNumber: r.invoiceNumber ?? formatInvoiceNumber(r.id, r.createdAt),
        status: r.status,
        gateway: r.gateway,
        reference: r.reference,
        providerOrderId: r.providerOrderId,
        refundStatus: r.refundStatus,
        subtotalAmount: r.subtotalAmount ?? r.amount,
        discountAmount: r.discountAmount,
        couponCode: r.coupon?.code ?? null,
        taxRate: r.taxRate,
        taxAmount: r.taxAmount,
        amount: r.amount,
        currency: r.currency,
        bundleId: r.bundleId,
        bundleTitle: r.bundle?.title ?? null,
        itemCount: r.items.length || (r.courseId ? 1 : 0),
        summaryTitle:
          r.bundle?.title ??
          (r.items.length > 1
            ? `${courseMap.get(r.items[0].courseId)?.title ?? 'Course'} + ${r.items.length - 1} more`
            : courseMap.get(r.items[0]?.courseId ?? r.courseId ?? 0)?.title ?? `Order #${r.id}`),
        paidAt: r.paidAt?.toISOString() ?? null,
        refundedAt: r.refundedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      paymentOptions: {
        razorpayEnabled: config.razorpayEnabled,
        razorpayKeyId: config.razorpayKeyId,
        manualPaymentsEnabled: config.manualPaymentsEnabled,
      },
    };
  }

  async getOrderDetail(actor: ActorContext, orderId: number): Promise<{ invoice: InvoiceDocumentDto; providerOrderId: string | null; razorpayKeyId: string | null }> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, bundle: { select: { title: true } }, coupon: { select: { code: true } } },
    });
    if (!order || (!actor.canManageAll && order.userId !== actor.userId)) {
      throw DomainException.notFound('Order not found.');
    }

    const courseIds = [
      ...(order.courseId ? [order.courseId] : []),
      ...order.items.map((i) => i.courseId),
    ];
    const [users, courseMap, config] = await Promise.all([
      this.remote.getUsersByIds([order.userId]),
      this.remote.getCoursesByIds(courseIds),
      this.configService.getConfig(),
    ]);
    const buyer = users.get(order.userId);
    const items =
      order.items.length > 0
        ? order.items.map((i) => ({
            courseId: i.courseId,
            courseTitle: courseMap.get(i.courseId)?.title ?? `Course #${i.courseId}`,
            unitPrice: i.unitPrice,
            discountAmount: i.discountAmount,
            taxAmount: i.taxAmount,
            totalAmount: i.totalAmount,
          }))
        : order.courseId
          ? [
              {
                courseId: order.courseId,
                courseTitle: courseMap.get(order.courseId)?.title ?? `Course #${order.courseId}`,
                unitPrice: order.subtotalAmount ?? order.amount,
                discountAmount: order.discountAmount,
                taxAmount: order.taxAmount,
                totalAmount: order.amount,
              },
            ]
          : [];

    return {
      providerOrderId: order.providerOrderId,
      razorpayKeyId: config.razorpayKeyId,
      invoice: {
        orderId: order.id,
        invoiceNumber: order.invoiceNumber ?? formatInvoiceNumber(order.id, order.createdAt),
        status: order.status,
        gateway: order.gateway,
        reference: order.reference,
        currency: order.currency,
        subtotalAmount: order.subtotalAmount ?? order.amount,
        discountAmount: order.discountAmount,
        couponCode: order.coupon?.code ?? null,
        taxRate: order.taxRate,
        taxAmount: order.taxAmount,
        amount: order.amount,
        bundleTitle: order.bundle?.title ?? null,
        buyerName: buyer?.name ?? `Learner #${order.userId}`,
        buyerEmail: buyer?.email ?? '',
        sellerName: config.gstCompanyName,
        sellerGstin: config.gstNumber,
        sellerAddress: config.gstAddress,
        issuedAt: order.createdAt.toISOString(),
        paidAt: order.paidAt?.toISOString() ?? null,
        refundedAt: order.refundedAt?.toISOString() ?? null,
        items,
      },
    };
  }

  async prepareRazorpayOrder(actor: ActorContext, orderId: number) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order || order.userId !== actor.userId) throw DomainException.notFound('Order not found.');
    if (order.status !== 'pending' || order.amount <= 0) {
      throw DomainException.failedPrecondition('This order is not payable online.');
    }

    const ids = order.items.length > 0 ? order.items.map((i) => i.courseId) : order.courseId ? [order.courseId] : [];
    const courseMap = await this.remote.getCoursesByIds(ids);
    for (const cid of ids) {
      if (courseMap.get(cid)?.status !== 'published') {
        throw DomainException.failedPrecondition('One or more courses in this order are no longer published.');
      }
    }

    let providerOrderId = order.providerOrderId;
    if (!providerOrderId) {
      const remote = await this.gateway.createOrder({
        amount: order.amount,
        currency: order.currency,
        receipt: `lms-${order.id}`,
        notes: { lms_order_id: String(order.id) },
      });
      await this.prisma.order.update({
        where: { id: order.id },
        data: { providerOrderId: remote.id, gateway: 'razorpay' },
      });
      providerOrderId = remote.id;
    }

    return {
      orderId: order.id,
      invoiceNumber: order.invoiceNumber,
      providerOrderId,
      amount: order.amount,
      currency: order.currency,
      keyId: this.gateway.getPublicKeyId(),
    };
  }

  async confirmRazorpayPayment(
    actor: ActorContext,
    orderId: number,
    input: { paymentId: string; signature: string },
  ) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.userId !== actor.userId) throw DomainException.notFound('Order not found.');
    if (!order.providerOrderId) {
      throw DomainException.failedPrecondition('Razorpay order has not been initialized yet.');
    }
    const paymentId = String(input.paymentId ?? '').trim();
    const signature = String(input.signature ?? '').trim();
    if (!this.gateway.verifyCheckoutSignature(order.providerOrderId, paymentId, signature)) {
      throw DomainException.invalidArgument('Invalid Razorpay payment signature.');
    }
    const payment = await this.gateway.fetchPayment(paymentId);
    await this.captureVerifiedPayment(order.id, payment);
    return { paid: true, order: await this.buildOrderSummary(order.id), message: 'Payment verified and access granted!' };
  }

  async captureVerifiedPayment(orderId: number, payment: GatewayPaymentEntity): Promise<void> {
    let newlyPaid = false;
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${100_000_000 + orderId})`;
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw DomainException.notFound('Order not found.');
      const valid =
        payment.order_id === order.providerOrderId &&
        payment.status === 'captured' &&
        payment.currency === order.currency &&
        Number(payment.amount) === order.amount &&
        Number(payment.amount_refunded ?? 0) === 0 &&
        /^pay_[a-zA-Z0-9]+$/.test(payment.id ?? '');
      if (!valid) {
        throw DomainException.invalidArgument('Payment details do not match this order or payment is not captured.');
      }
      if (order.status === 'paid' && order.providerPaymentId === payment.id) {
        return;
      }
      if (order.status !== 'pending') {
        throw DomainException.alreadyExists('This order requires manual reconciliation.');
      }
      const duplicate = await tx.order.findFirst({
        where: { providerPaymentId: payment.id, id: { not: order.id } },
      });
      if (duplicate) throw DomainException.alreadyExists('Payment ID already linked to another order.');

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'paid',
          providerPaymentId: payment.id,
          reference: payment.id,
          paidAt: new Date(),
          gateway: 'razorpay',
        },
      });
      newlyPaid = true;
    });

    if (newlyPaid) {
      await this.finalizePaidOrder(orderId);
    }
  }

  async recordRefund(orderId: number, refund: GatewayRefundEntity): Promise<void> {
    let newlyRefunded: { userId: number; courseIds: number[]; bundleId: number | null; amount: number } | null = null;
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${100_000_000 + orderId})`;
      const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
      if (!order) throw DomainException.notFound('Order not found.');
      if (
        refund.payment_id !== order.providerPaymentId ||
        Number(refund.amount) !== order.amount ||
        !refund.id ||
        !['pending', 'processed', 'failed'].includes(refund.status)
      ) {
        throw DomainException.invalidArgument('Refund entity does not match the full order amount.');
      }
      if (order.status === 'refunded') return;

      await tx.order.update({
        where: { id: order.id },
        data: {
          providerRefundId: refund.id,
          refundStatus: refund.status,
          ...(refund.status === 'processed' ? { status: 'refunded', refundedAt: new Date() } : {}),
        },
      });
      if (refund.status === 'processed') {
        await this.earnings.reverseForOrder(order.id, tx);
        const courseIds =
          order.items.length > 0 ? order.items.map((i) => i.courseId) : order.courseId ? [order.courseId] : [];
        newlyRefunded = { userId: order.userId, courseIds, bundleId: order.bundleId, amount: order.amount };
      }
    });

    if (newlyRefunded) {
      await this.finalizeRefundedOrder(orderId, newlyRefunded);
    }
  }

  async processRazorpayWebhook(rawBody: string, signature: string, rawEventId: string) {
    if (!this.gateway.hasWebhookSecret()) {
      throw DomainException.unavailable('Razorpay webhook secret is not configured.');
    }
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_WEBHOOK_BYTES) {
      throw DomainException.invalidArgument('Webhook payload exceeds 256 KB limit.');
    }
    if (!this.gateway.verifyWebhookSignature(rawBody, signature)) {
      throw DomainException.invalidArgument('Invalid webhook signature.');
    }

    let payload: { event?: string; payload?: Record<string, { entity?: Record<string, unknown> }> };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      throw DomainException.invalidArgument('Malformed webhook JSON.');
    }
    if (!payload || typeof payload.event !== 'string') {
      throw DomainException.invalidArgument('Missing webhook event type.');
    }

    const payloadHash = sha256Hex(rawBody);
    const eventId = (rawEventId || payloadHash).trim();
    if (eventId.length > 200) throw DomainException.invalidArgument('Invalid webhook event ID.');

    const existing = await this.prisma.paymentWebhook.findUnique({ where: { eventId } });
    if (existing) {
      if (!safeEqualString(existing.payloadHash, payloadHash)) {
        throw DomainException.invalidArgument('Webhook replay payload hash mismatch.');
      }
      if (existing.processedAt) {
        return { received: true, duplicate: true };
      }
    } else {
      await this.prisma.paymentWebhook.create({
        data: { eventId, event: payload.event, payloadHash },
      });
    }

    if (payload.event === 'payment.captured' || payload.event === 'order.paid') {
      const entity = (payload.payload?.payment?.entity ?? {}) as unknown as GatewayPaymentEntity;
      if (entity.order_id) {
        const order = await this.prisma.order.findUnique({ where: { providerOrderId: entity.order_id } });
        if (order) await this.captureVerifiedPayment(order.id, entity);
      }
    } else if (payload.event === 'refund.processed' || payload.event === 'refund.failed') {
      const entity = (payload.payload?.refund?.entity ?? {}) as unknown as GatewayRefundEntity;
      if (entity.payment_id) {
        const order = await this.prisma.order.findUnique({ where: { providerPaymentId: entity.payment_id } });
        if (order) await this.recordRefund(order.id, entity);
      }
    } else if (payload.event.startsWith('subscription.')) {
      const entity = payload.payload?.subscription?.entity ?? {};
      await this.memberships.handleRazorpayWebhook(payload.event, entity);
    }

    await this.prisma.paymentWebhook.update({
      where: { eventId },
      data: { processedAt: new Date() },
    });
    return { received: true, duplicate: false };
  }

  // ---- Admin Orders ----

  async listAdminOrders(query: { status?: string; search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const where: Prisma.OrderWhereInput = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
    };

    const rows = await this.prisma.order.findMany({
      where,
      include: { items: true, bundle: { select: { title: true } }, coupon: { select: { code: true } } },
      orderBy: { id: 'desc' },
      take: 300,
    });
    const [users, courseMap] = await Promise.all([
      this.remote.getUsersByIds(rows.map((r) => r.userId)),
      this.remote.getCoursesByIds(
        rows.flatMap((r) => [...(r.courseId ? [r.courseId] : []), ...r.items.map((i) => i.courseId)]),
      ),
    ]);

    const search = query.search?.trim().toLowerCase();
    const mapped = rows
      .map((r) => {
        const u = users.get(r.userId);
        const invoiceNumber = r.invoiceNumber ?? formatInvoiceNumber(r.id, r.createdAt);
        const summaryTitle =
          r.bundle?.title ??
          (r.items.length > 1
            ? `${courseMap.get(r.items[0].courseId)?.title ?? 'Course'} + ${r.items.length - 1} more`
            : courseMap.get(r.items[0]?.courseId ?? r.courseId ?? 0)?.title ?? `Order #${r.id}`);
        return {
          id: r.id,
          invoiceNumber,
          userId: r.userId,
          userName: u?.name ?? `User #${r.userId}`,
          userEmail: u?.email ?? '',
          summaryTitle,
          itemCount: r.items.length || (r.courseId ? 1 : 0),
          subtotalAmount: r.subtotalAmount ?? r.amount,
          discountAmount: r.discountAmount,
          couponCode: r.coupon?.code ?? null,
          taxRate: r.taxRate,
          taxAmount: r.taxAmount,
          amount: r.amount,
          currency: r.currency,
          status: r.status,
          gateway: r.gateway,
          reference: r.reference,
          providerOrderId: r.providerOrderId,
          providerPaymentId: r.providerPaymentId,
          refundStatus: r.refundStatus,
          paidAt: r.paidAt?.toISOString() ?? null,
          refundedAt: r.refundedAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        };
      })
      .filter((r) => {
        if (!search) return true;
        return (
          r.invoiceNumber.toLowerCase().includes(search) ||
          r.userName.toLowerCase().includes(search) ||
          r.userEmail.toLowerCase().includes(search) ||
          r.summaryTitle.toLowerCase().includes(search)
        );
      });

    const totalRevenue = mapped.filter((r) => r.status === 'paid').reduce((sum, r) => sum + r.amount, 0);
    const totalTax = mapped.filter((r) => r.status === 'paid').reduce((sum, r) => sum + r.taxAmount, 0);
    const start = (page - 1) * limit;
    return {
      total: mapped.length,
      page,
      limit,
      summary: {
        paidCount: mapped.filter((r) => r.status === 'paid').length,
        pendingCount: mapped.filter((r) => r.status === 'pending').length,
        refundedCount: mapped.filter((r) => r.status === 'refunded').length,
        totalRevenue,
        totalTax,
      },
      items: mapped.slice(start, start + limit),
    };
  }

  async adminSettleOrder(orderId: number, input: { status: string; reference?: string }) {
    const status = input.status === 'paid' ? 'paid' : input.status === 'cancelled' ? 'cancelled' : '';
    if (!status) throw DomainException.invalidArgument('Status must be "paid" or "cancelled".');

    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${100_000_000 + orderId})`;
      const order = await tx.order.findUnique({ where: { id: orderId } });
      if (!order) throw DomainException.notFound('Order not found.');
      if (order.status !== 'pending') {
        throw DomainException.failedPrecondition('Only pending orders can be manually settled.');
      }
      if (order.providerOrderId !== null) {
        throw DomainException.failedPrecondition(
          'Razorpay gateway orders are updated only by verified payment events.',
        );
      }
      await tx.order.update({
        where: { id: order.id },
        data: {
          status,
          gateway: 'manual',
          reference: input.reference?.trim().slice(0, 180) || (status === 'paid' ? 'Manual approval' : 'Cancelled by admin'),
          paidAt: status === 'paid' ? new Date() : null,
        },
      });
    });

    if (status === 'paid') {
      await this.finalizePaidOrder(orderId);
    }
    return { message: `Order #${orderId} marked as ${status}.` };
  }

  async adminRefundOrder(orderId: number, input: { reference?: string }) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw DomainException.notFound('Order not found.');
    if (order.status !== 'paid') {
      throw DomainException.failedPrecondition('Only paid orders can be refunded.');
    }

    if (order.gateway === 'razorpay' && order.providerPaymentId) {
      if (order.refundStatus === 'pending') {
        return { message: 'A Razorpay refund is already pending for this order.' };
      }
      const refund = await this.gateway.refundPayment({
        paymentId: order.providerPaymentId,
        amount: order.amount,
        idempotencyKey: `lms-full-refund-${order.id}`,
      });
      await this.recordRefund(order.id, refund);
      return {
        message:
          refund.status === 'processed'
            ? 'Razorpay refund processed and enrollments revoked.'
            : `Razorpay refund initiated (${refund.status}).`,
      };
    }

    // Manual or coupon paid order full refund reversal
    const courseIds =
      order.items.length > 0 ? order.items.map((i) => i.courseId) : order.courseId ? [order.courseId] : [];
    await this.prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'refunded',
          refundStatus: 'processed',
          refundedAt: new Date(),
          reference: input.reference?.trim().slice(0, 180) || order.reference || 'Manual refund',
        },
      });
      await this.earnings.reverseForOrder(order.id, tx);
    });
    await this.finalizeRefundedOrder(order.id, {
      userId: order.userId,
      courseIds,
      bundleId: order.bundleId,
      amount: order.amount,
    });
    return { message: `Order #${order.id} refunded, earnings reversed, and access revoked.` };
  }

  private async finalizePaidOrder(orderId: number): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order || order.status !== 'paid') return;

    let courseIds =
      order.items.length > 0 ? order.items.map((i) => i.courseId) : order.courseId ? [order.courseId] : [];
    let expiresAt: string | null = null;

    if (order.bundleId) {
      const granted = await this.bundles.grantBundle(order.userId, order.bundleId);
      courseIds = granted.publishedCourseIds;
      expiresAt = granted.expiresAt?.toISOString() ?? null;
    }

    await this.remote.provisionEnrollments({
      userId: order.userId,
      courseIds,
      expiresAt,
      repurchaseAction: order.repurchaseAction,
    });
    await this.earnings.recordForOrder(order.id);

    await this.eventBus.publish(EVENT_ROUTING_KEYS.ORDER_PAID, {
      orderId: order.id,
      userId: order.userId,
      courseIds,
      bundleId: order.bundleId,
      amount: order.amount,
      currency: order.currency,
    });
  }

  private async finalizeRefundedOrder(
    orderId: number,
    info: { userId: number; courseIds: number[]; bundleId: number | null; amount: number },
  ): Promise<void> {
    if (info.bundleId) {
      await this.bundles.revokeBundle(info.userId, info.bundleId);
    }
    await this.remote.revokeEnrollments(info.userId, info.courseIds);
    await this.eventBus.publish(EVENT_ROUTING_KEYS.ORDER_REFUNDED, {
      orderId,
      userId: info.userId,
      courseIds: info.courseIds,
      amount: info.amount,
    });
  }

  async getInternalRevenueAnalytics(input: { startIso: string; endIso: string }) {
    const start = new Date(input.startIso);
    const end = new Date(input.endIso);
    const [paidAgg, refundAgg, activeSubscribers, pendingPayoutAgg, bundleEnrollments] = await Promise.all([
      this.prisma.order.aggregate({
        where: { status: 'paid', createdAt: { gte: start, lte: end } },
        _sum: { amount: true, discountAmount: true, taxAmount: true },
        _count: { id: true },
      }),
      this.prisma.order.aggregate({
        where: { status: 'refunded', createdAt: { gte: start, lte: end } },
        _sum: { amount: true },
        _count: { id: true },
      }),
      this.prisma.userSubscription.count({ where: { status: { in: ['active', 'trialing'] } } }),
      this.prisma.instructorPayout.aggregate({ where: { status: 'pending' }, _sum: { amount: true } }),
      this.prisma.bundleEnrollment.count({ where: { status: 'active' } }),
    ]);

    const gross = paidAgg._sum.amount ?? 0;
    const tax = paidAgg._sum.taxAmount ?? 0;
    return {
      gross,
      discounts: paidAgg._sum.discountAmount ?? 0,
      tax,
      net: Math.max(0, gross - tax),
      paidCount: paidAgg._count.id,
      refunded: refundAgg._sum.amount ?? 0,
      refundCount: refundAgg._count.id,
      activeSubscribers,
      pendingPayoutAmount: pendingPayoutAgg._sum.amount ?? 0,
      bundleEnrollments,
    };
  }

  private async buildOrderSummary(orderId: number) {
    const o = await this.prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    return {
      id: o.id,
      invoiceNumber: o.invoiceNumber ?? formatInvoiceNumber(o.id, o.createdAt),
      status: o.status,
      gateway: o.gateway,
      subtotalAmount: o.subtotalAmount ?? o.amount,
      discountAmount: o.discountAmount,
      taxRate: o.taxRate,
      taxAmount: o.taxAmount,
      amount: o.amount,
      currency: o.currency,
      providerOrderId: o.providerOrderId,
      createdAt: o.createdAt.toISOString(),
    };
  }
}
