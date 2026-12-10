import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type ActorContext } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import {
  addMonths,
  doesPlanCoverCourse,
  isSubscriptionAccessible,
  periodMonthsForInterval,
  slugify,
} from '../domain/commerce.helpers';
import { PAYMENT_GATEWAY_TOKEN, type IPaymentGatewayPort } from '../domain/payment-gateway.port';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';
import { CommerceConfigService } from './commerce-config.service';

@Injectable()
export class MembershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    private readonly configService: CommerceConfigService,
    @Inject(PAYMENT_GATEWAY_TOKEN) private readonly gateway: IPaymentGatewayPort,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async activeSubscriptionForCourse(
    userId: number,
    course: { id: number; categoryId: number | null; categoryIds?: number[] },
  ) {
    const subs = await this.prisma.userSubscription.findMany({
      where: { userId, status: { in: ['active', 'trialing', 'cancelled'] } },
      include: { plan: { include: { courses: true } } },
      orderBy: { id: 'desc' },
    });
    const now = new Date();
    return (
      subs.find(
        (sub) =>
          isSubscriptionAccessible(sub, now) &&
          sub.plan &&
          doesPlanCoverCourse(
            {
              scope: sub.plan.scope,
              categoryId: sub.plan.categoryId,
              courseIds: sub.plan.courses.map((c) => c.courseId),
            },
            course,
          ),
      ) ?? null
    );
  }

  async listPublicPlans(viewerUserId: number) {
    const [plans, mySubs] = await Promise.all([
      this.prisma.membershipPlan.findMany({
        where: { active: true, deletedAt: null },
        include: { courses: true },
        orderBy: [{ featured: 'desc' }, { price: 'asc' }],
      }),
      viewerUserId > 0
        ? this.prisma.userSubscription.findMany({
            where: { userId: viewerUserId },
            orderBy: { id: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const courseMap = await this.remote.getCoursesByIds(plans.flatMap((p) => p.courses.map((c) => c.courseId)));
    const latestByPlan = new Map<number, (typeof mySubs)[number]>();
    for (const s of mySubs) {
      if (!latestByPlan.has(s.planId)) latestByPlan.set(s.planId, s);
    }

    return {
      items: plans.map((p) => {
        const sub = latestByPlan.get(p.id) ?? null;
        return {
          id: p.id,
          name: p.name,
          slug: p.slug,
          description: p.description,
          scope: p.scope,
          categoryId: p.categoryId,
          interval: p.interval,
          price: p.price,
          enrollmentFee: p.enrollmentFee,
          trialDays: p.trialDays,
          certificateEnabled: p.certificateEnabled,
          featured: p.featured,
          courseCount: p.courses.length,
          courses: p.courses
            .map((c) => courseMap.get(c.courseId))
            .filter((c): c is NonNullable<typeof c> => Boolean(c))
            .map((c) => ({ id: c.id, title: c.title, slug: c.slug })),
          subscription: sub ? this.formatSub(sub) : null,
        };
      }),
    };
  }

  async getMySubscriptions(actor: ActorContext) {
    const rows = await this.prisma.userSubscription.findMany({
      where: { userId: actor.userId },
      include: { plan: true },
      orderBy: { id: 'desc' },
    });
    return {
      items: rows.map((r) => ({
        ...this.formatSub(r),
        planName: r.plan.name,
        planSlug: r.plan.slug,
        planScope: r.plan.scope,
        planInterval: r.plan.interval,
        planPrice: r.plan.price,
      })),
    };
  }

  async subscribe(actor: ActorContext, planId: number) {
    const plan = await this.prisma.membershipPlan.findFirst({
      where: { id: planId, active: true, deletedAt: null },
    });
    if (!plan) throw DomainException.notFound('Membership plan not found.');

    const existing = await this.prisma.userSubscription.findFirst({
      where: { userId: actor.userId, planId, status: { in: ['active', 'trialing', 'pending'] } },
      orderBy: { id: 'desc' },
    });
    if (existing) {
      return { subscription: this.formatSub(existing), message: `You already have a ${existing.status} subscription to ${plan.name}.` };
    }

    const now = new Date();
    const months = periodMonthsForInterval(plan.interval);
    const config = await this.configService.getConfig();
    const razorpayReady = config.razorpayEnabled && Boolean(plan.razorpayPlanId);

    if (plan.price > 0 && razorpayReady && plan.razorpayPlanId) {
      const totalCount = plan.interval === 'yearly' ? 5 : plan.interval === 'quarterly' ? 8 : 12;
      const trialEndsAt = plan.trialDays > 0 ? new Date(now.getTime() + plan.trialDays * 86_400_000) : null;
      const remote = await this.gateway.createSubscription({
        planId: plan.razorpayPlanId,
        totalCount,
        ...(trialEndsAt ? { startAtEpoch: Math.floor(trialEndsAt.getTime() / 1000) } : {}),
        notes: { lms_user_id: String(actor.userId), lms_plan_id: String(plan.id) },
      });

      const created = await this.prisma.userSubscription.create({
        data: {
          userId: actor.userId,
          planId: plan.id,
          status: trialEndsAt ? 'trialing' : 'pending',
          gateway: 'razorpay',
          providerSubscriptionId: remote.id,
          providerShortUrl: remote.short_url ?? null,
          trialEndsAt,
          currentPeriodStart: now,
          currentPeriodEnd: trialEndsAt ?? addMonths(now, months),
        },
      });
      await this.emitSubEvent(created);
      return {
        subscription: this.formatSub(created),
        message: remote.short_url
          ? 'Subscription initialized. Complete authorization via Razorpay link.'
          : 'Razorpay subscription initialized.',
      };
    }

    if (plan.price === 0 || plan.trialDays > 0) {
      const isTrial = plan.price > 0 && plan.trialDays > 0;
      const periodEnd = isTrial ? new Date(now.getTime() + plan.trialDays * 86_400_000) : addMonths(now, months);
      const created = await this.prisma.userSubscription.create({
        data: {
          userId: actor.userId,
          planId: plan.id,
          status: isTrial ? 'trialing' : 'active',
          gateway: plan.price === 0 ? 'free' : 'trial',
          trialEndsAt: isTrial ? periodEnd : null,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        },
      });
      await this.emitSubEvent(created);
      return {
        subscription: this.formatSub(created),
        message: isTrial ? `${plan.trialDays}-day free trial started for ${plan.name}.` : `${plan.name} membership activated!`,
      };
    }

    if (!config.manualPaymentsEnabled) {
      throw DomainException.failedPrecondition('Paid memberships are currently unavailable.');
    }

    const created = await this.prisma.userSubscription.create({
      data: {
        userId: actor.userId,
        planId: plan.id,
        status: 'pending',
        gateway: 'manual',
        currentPeriodStart: now,
        currentPeriodEnd: addMonths(now, months),
      },
    });
    return {
      subscription: this.formatSub(created),
      message: 'Subscription request created (pending admin approval).',
    };
  }

  async cancel(actor: ActorContext, subscriptionId: number) {
    const sub = await this.prisma.userSubscription.findUnique({ where: { id: subscriptionId } });
    if (!sub || (!actor.canManageAll && sub.userId !== actor.userId)) {
      throw DomainException.notFound('Subscription not found.');
    }
    if (sub.status === 'cancelled') {
      return { subscription: this.formatSub(sub), message: 'Subscription is already cancelled.' };
    }
    if (sub.gateway === 'razorpay' && sub.providerSubscriptionId) {
      await this.gateway.cancelSubscription(sub.providerSubscriptionId);
    }
    const updated = await this.prisma.userSubscription.update({
      where: { id: sub.id },
      data: { status: 'cancelled', cancelledAt: new Date() },
    });
    await this.emitSubEvent(updated);
    return { subscription: this.formatSub(updated), message: 'Subscription cancelled.' };
  }

  async enrollCourseViaMembership(actor: ActorContext, courseId: number) {
    const course = await this.remote.getCourseDetail(courseId);
    if (course.status !== 'published') {
      throw DomainException.notFound('Published course not found.');
    }
    const sub = await this.activeSubscriptionForCourse(actor.userId, {
      id: course.id,
      categoryId: course.categoryId,
      categoryIds: course.categories.map((c) => c.id),
    });
    if (!sub) {
      throw DomainException.permissionDenied('No active membership covers this course.');
    }

    await this.remote.provisionEnrollments({
      userId: actor.userId,
      courseIds: [course.id],
      expiresAt: sub.currentPeriodEnd?.toISOString() ?? null,
    });
    return {
      enrolled: true,
      expiresAt: sub.currentPeriodEnd?.toISOString() ?? null,
      message: `Enrolled in "${course.title}" via your ${sub.plan.name} membership.`,
    };
  }

  async handleRazorpayWebhook(event: string, entity: Record<string, unknown>): Promise<void> {
    const providerId = String(entity?.id ?? '').trim();
    if (!providerId) return;
    const sub = await this.prisma.userSubscription.findUnique({
      where: { providerSubscriptionId: providerId },
      include: { plan: true },
    });
    if (!sub) return;

    const now = new Date();
    if (event === 'subscription.activated' || event === 'subscription.charged') {
      const start = entity.current_start ? new Date(Number(entity.current_start) * 1000) : now;
      const end = entity.current_end
        ? new Date(Number(entity.current_end) * 1000)
        : addMonths(start, periodMonthsForInterval(sub.plan.interval));
      const updated = await this.prisma.userSubscription.update({
        where: { id: sub.id },
        data: { status: 'active', currentPeriodStart: start, currentPeriodEnd: end, cancelledAt: null },
      });
      await this.emitSubEvent(updated);
    } else if (event === 'subscription.halted' || event === 'subscription.pending') {
      const updated = await this.prisma.userSubscription.update({
        where: { id: sub.id },
        data: { status: 'past_due' },
      });
      await this.emitSubEvent(updated);
    } else if (event === 'subscription.cancelled' || event === 'subscription.completed') {
      const updated = await this.prisma.userSubscription.update({
        where: { id: sub.id },
        data: {
          status: event === 'subscription.completed' ? 'expired' : 'cancelled',
          cancelledAt: sub.cancelledAt ?? now,
        },
      });
      await this.emitSubEvent(updated);
    }
  }

  // ---- Admin ----

  async listAdminPlans() {
    const rows = await this.prisma.membershipPlan.findMany({
      where: { deletedAt: null },
      include: {
        courses: true,
        _count: { select: { subscriptions: { where: { status: { in: ['active', 'trialing'] } } } } },
      },
      orderBy: { id: 'desc' },
    });
    return {
      items: rows.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        description: p.description,
        scope: p.scope,
        categoryId: p.categoryId,
        interval: p.interval,
        price: p.price,
        enrollmentFee: p.enrollmentFee,
        trialDays: p.trialDays,
        certificateEnabled: p.certificateEnabled,
        razorpayPlanId: p.razorpayPlanId,
        active: p.active,
        featured: p.featured,
        courseIds: p.courses.map((c) => c.courseId),
        activeSubscribers: p._count.subscriptions,
        createdAt: p.createdAt.toISOString(),
      })),
    };
  }

  async createPlan(input: {
    name: string;
    slug?: string;
    description?: string | null;
    scope?: string;
    categoryId?: number | null;
    interval?: string;
    price?: number;
    enrollmentFee?: number;
    trialDays?: number;
    certificateEnabled?: boolean;
    razorpayPlanId?: string | null;
    active?: boolean;
    featured?: boolean;
    courseIds?: number[];
  }) {
    const name = String(input.name ?? '').trim().slice(0, 140);
    if (!name) throw DomainException.invalidArgument('Plan name is required.');
    const scope = ['all', 'category', 'selected'].includes(String(input.scope)) ? String(input.scope) : 'all';
    const interval = ['monthly', 'quarterly', 'yearly', 'lifetime'].includes(String(input.interval))
      ? String(input.interval)
      : 'monthly';
    const slug = await this.uniqueSlug(slugify(input.slug?.trim() || name, 'plan'));
    const courseIds =
      scope === 'selected'
        ? [...new Set((input.courseIds ?? []).map(Number).filter((x) => Number.isInteger(x) && x > 0))]
        : [];

    const created = await this.prisma.membershipPlan.create({
      data: {
        name,
        slug,
        description: input.description?.trim().slice(0, 5000) || null,
        scope,
        categoryId: scope === 'category' && input.categoryId ? Number(input.categoryId) : null,
        interval,
        price: Math.max(0, Math.trunc(Number(input.price ?? 0) || 0)),
        enrollmentFee: Math.max(0, Math.trunc(Number(input.enrollmentFee ?? 0) || 0)),
        trialDays: Math.max(0, Math.min(365, Math.trunc(Number(input.trialDays ?? 0) || 0))),
        certificateEnabled: input.certificateEnabled !== false,
        razorpayPlanId: input.razorpayPlanId?.trim().slice(0, 100) || null,
        active: input.active !== false,
        featured: Boolean(input.featured),
        courses: { create: courseIds.map((courseId) => ({ courseId })) },
      },
    });
    return { plan: created, message: `Plan "${created.name}" created.` };
  }

  async updatePlan(
    id: number,
    input: Partial<Parameters<MembershipService['createPlan']>[0]>,
  ) {
    const existing = await this.prisma.membershipPlan.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw DomainException.notFound('Membership plan not found.');
    const scope =
      input.scope && ['all', 'category', 'selected'].includes(input.scope) ? input.scope : existing.scope;
    const interval =
      input.interval && ['monthly', 'quarterly', 'yearly', 'lifetime'].includes(input.interval)
        ? input.interval
        : existing.interval;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (Array.isArray(input.courseIds)) {
        await tx.membershipPlanCourse.deleteMany({ where: { planId: id } });
        const cleanIds =
          scope === 'selected'
            ? [...new Set(input.courseIds.map(Number).filter((x) => Number.isInteger(x) && x > 0))]
            : [];
        if (cleanIds.length > 0) {
          await tx.membershipPlanCourse.createMany({
            data: cleanIds.map((courseId) => ({ planId: id, courseId })),
          });
        }
      }
      return tx.membershipPlan.update({
        where: { id },
        data: {
          scope,
          interval,
          ...(input.name !== undefined ? { name: input.name.trim().slice(0, 140) || existing.name } : {}),
          ...(input.description !== undefined ? { description: input.description?.trim().slice(0, 5000) || null } : {}),
          ...(input.categoryId !== undefined
            ? { categoryId: scope === 'category' && input.categoryId ? Number(input.categoryId) : null }
            : {}),
          ...(input.price !== undefined ? { price: Math.max(0, Math.trunc(Number(input.price) || 0)) } : {}),
          ...(input.enrollmentFee !== undefined
            ? { enrollmentFee: Math.max(0, Math.trunc(Number(input.enrollmentFee) || 0)) }
            : {}),
          ...(input.trialDays !== undefined
            ? { trialDays: Math.max(0, Math.min(365, Math.trunc(Number(input.trialDays) || 0))) }
            : {}),
          ...(input.certificateEnabled !== undefined ? { certificateEnabled: Boolean(input.certificateEnabled) } : {}),
          ...(input.razorpayPlanId !== undefined ? { razorpayPlanId: input.razorpayPlanId?.trim().slice(0, 100) || null } : {}),
          ...(input.active !== undefined ? { active: Boolean(input.active) } : {}),
          ...(input.featured !== undefined ? { featured: Boolean(input.featured) } : {}),
        },
      });
    });
    return { plan: updated, message: `Plan "${updated.name}" updated.` };
  }

  async deletePlan(id: number) {
    const existing = await this.prisma.membershipPlan.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw DomainException.notFound('Membership plan not found.');
    await this.prisma.membershipPlan.update({
      where: { id },
      data: { deletedAt: new Date(), active: false },
    });
    return { success: true, message: `Plan "${existing.name}" deleted.` };
  }

  async listAdminSubscriptions(query: { status?: string; search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const where: Prisma.UserSubscriptionWhereInput = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
    };
    const rows = await this.prisma.userSubscription.findMany({
      where,
      include: { plan: true },
      orderBy: { id: 'desc' },
      take: 300,
    });
    const users = await this.remote.getUsersByIds(rows.map((r) => r.userId));
    const search = query.search?.trim().toLowerCase();
    const mapped = rows
      .map((r) => {
        const u = users.get(r.userId);
        return {
          ...this.formatSub(r),
          userName: u?.name ?? `User #${r.userId}`,
          userEmail: u?.email ?? '',
          planName: r.plan.name,
          planInterval: r.plan.interval,
          planPrice: r.plan.price,
        };
      })
      .filter((r) => {
        if (!search) return true;
        return (
          r.userName.toLowerCase().includes(search) ||
          r.userEmail.toLowerCase().includes(search) ||
          r.planName.toLowerCase().includes(search)
        );
      });

    const start = (page - 1) * limit;
    return { total: mapped.length, page, limit, items: mapped.slice(start, start + limit) };
  }

  async adminUpdateSubscription(id: number, input: { status: string }) {
    const allowed = new Set(['active', 'trialing', 'past_due', 'cancelled', 'expired']);
    if (!allowed.has(input.status)) {
      throw DomainException.invalidArgument('Invalid subscription status.');
    }
    const existing = await this.prisma.userSubscription.findUnique({
      where: { id },
      include: { plan: true },
    });
    if (!existing) throw DomainException.notFound('Subscription not found.');

    const now = new Date();
    const updated = await this.prisma.userSubscription.update({
      where: { id },
      data: {
        status: input.status,
        ...(input.status === 'active'
          ? {
              currentPeriodStart: now,
              currentPeriodEnd: addMonths(now, periodMonthsForInterval(existing.plan.interval)),
              cancelledAt: null,
            }
          : {}),
        ...(input.status === 'cancelled' ? { cancelledAt: now } : {}),
      },
    });
    await this.emitSubEvent(updated);
    return { subscription: this.formatSub(updated), message: `Subscription marked as ${input.status}.` };
  }

  private async uniqueSlug(base: string): Promise<string> {
    let candidate = base;
    for (let i = 2; i < 50; i++) {
      const clash = await this.prisma.membershipPlan.findUnique({ where: { slug: candidate } });
      if (!clash) return candidate;
      candidate = `${base}-${i}`;
    }
    return `${base}-${Date.now()}`;
  }

  private formatSub(s: {
    id: number;
    userId: number;
    planId: number;
    status: string;
    gateway: string;
    providerSubscriptionId: string | null;
    providerShortUrl: string | null;
    trialEndsAt: Date | null;
    currentPeriodStart: Date | null;
    currentPeriodEnd: Date | null;
    cancelledAt: Date | null;
    createdAt: Date;
  }) {
    return {
      id: s.id,
      userId: s.userId,
      planId: s.planId,
      status: s.status,
      accessible: isSubscriptionAccessible(s),
      gateway: s.gateway,
      providerSubscriptionId: s.providerSubscriptionId,
      providerShortUrl: s.providerShortUrl,
      trialEndsAt: s.trialEndsAt?.toISOString() ?? null,
      currentPeriodStart: s.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: s.currentPeriodEnd?.toISOString() ?? null,
      cancelledAt: s.cancelledAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
    };
  }

  private async emitSubEvent(s: { id: number; userId: number; planId: number; status: string }): Promise<void> {
    await this.eventBus.publish(EVENT_ROUTING_KEYS.SUBSCRIPTION_UPDATED, {
      subscriptionId: s.id,
      userId: s.userId,
      planId: s.planId,
      status: s.status,
    });
  }
}
