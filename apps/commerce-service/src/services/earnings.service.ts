import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type ActorContext } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { splitInstructorRevenue } from '../domain/commerce.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';
import { CommerceConfigService } from './commerce-config.service';

@Injectable()
export class EarningsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    private readonly configService: CommerceConfigService,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  async recordForOrder(orderId: number): Promise<void> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });
    if (!order || order.status !== 'paid') return;

    const config = await this.configService.getConfig();
    const lines =
      order.items.length > 0
        ? order.items.map((i) => ({
            courseId: i.courseId,
            netRevenue: Math.max(0, i.totalAmount - i.taxAmount),
          }))
        : order.courseId
          ? [{ courseId: order.courseId, netRevenue: Math.max(0, order.amount - order.taxAmount) }]
          : [];

    for (const line of lines) {
      if (line.netRevenue <= 0) continue;
      const course = await this.remote.getCourseDetail(line.courseId).catch(() => null);
      if (!course) continue;
      const recipients = [course.instructorId, ...(course.coInstructorIds ?? [])].filter((id) => id > 0);
      const splits = splitInstructorRevenue(line.netRevenue, recipients, () => config.defaultCommissionPercent);

      for (const split of splits) {
        await this.prisma.instructorEarning.upsert({
          where: {
            orderId_courseId_instructorId: {
              orderId: order.id,
              courseId: course.id,
              instructorId: split.instructorId,
            },
          },
          create: {
            orderId: order.id,
            courseId: course.id,
            instructorId: split.instructorId,
            grossAmount: split.grossAmount,
            commissionRate: split.commissionRate,
            instructorAmount: split.instructorAmount,
            platformFee: split.platformFee,
            status: 'available',
          },
          update: {},
        });
      }
    }
  }

  async reverseForOrder(orderId: number, tx: Prisma.TransactionClient | PrismaService = this.prisma): Promise<void> {
    await tx.instructorEarning.updateMany({
      where: { orderId, status: 'available' },
      data: { status: 'reversed' },
    });
  }

  async summaryFor(instructorId: number, tx: Prisma.TransactionClient | PrismaService = this.prisma) {
    const [earnedAgg, reversedAgg, paidAgg, pendingAgg] = await Promise.all([
      tx.instructorEarning.aggregate({
        where: { instructorId, status: 'available' },
        _sum: { instructorAmount: true, platformFee: true, grossAmount: true },
      }),
      tx.instructorEarning.aggregate({
        where: { instructorId, status: 'reversed' },
        _sum: { instructorAmount: true },
      }),
      tx.instructorPayout.aggregate({
        where: { instructorId, status: 'paid' },
        _sum: { amount: true },
      }),
      tx.instructorPayout.aggregate({
        where: { instructorId, status: 'pending' },
        _sum: { amount: true },
      }),
    ]);

    const earned = earnedAgg._sum.instructorAmount ?? 0;
    const reversed = reversedAgg._sum.instructorAmount ?? 0;
    const paidOut = paidAgg._sum.amount ?? 0;
    const pendingPayouts = pendingAgg._sum.amount ?? 0;

    return {
      gross: earnedAgg._sum.grossAmount ?? 0,
      platformFee: earnedAgg._sum.platformFee ?? 0,
      earned,
      reversed,
      paidOut,
      pendingPayouts,
      available: Math.max(0, earned - paidOut - pendingPayouts),
    };
  }

  async getDashboard(actor: ActorContext, query: { status?: string }) {
    const config = await this.configService.getConfig();
    const mySummary = await this.summaryFor(actor.userId);
    const ledgerWhere: Prisma.InstructorEarningWhereInput = actor.canManageAll
      ? {}
      : { instructorId: actor.userId };
    const payoutWhere: Prisma.InstructorPayoutWhereInput = {
      ...(actor.canManageAll ? {} : { instructorId: actor.userId }),
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
    };

    const [ledger, payouts, platformAgg, platformPaidAgg, platformPendingAgg] = await Promise.all([
      this.prisma.instructorEarning.findMany({
        where: ledgerWhere,
        include: { order: { select: { invoiceNumber: true, paidAt: true } } },
        orderBy: { id: 'desc' },
        take: 100,
      }),
      this.prisma.instructorPayout.findMany({
        where: payoutWhere,
        orderBy: { id: 'desc' },
        take: 100,
      }),
      actor.canManageAll
        ? this.prisma.instructorEarning.aggregate({
            where: { status: 'available' },
            _sum: { grossAmount: true, instructorAmount: true, platformFee: true },
          })
        : Promise.resolve(null),
      actor.canManageAll
        ? this.prisma.instructorPayout.aggregate({ where: { status: 'paid' }, _sum: { amount: true } })
        : Promise.resolve(null),
      actor.canManageAll
        ? this.prisma.instructorPayout.aggregate({ where: { status: 'pending' }, _sum: { amount: true } })
        : Promise.resolve(null),
    ]);

    const [users, courses] = await Promise.all([
      this.remote.getUsersByIds([
        ...ledger.map((l) => l.instructorId),
        ...payouts.map((p) => p.instructorId),
      ]),
      this.remote.getCoursesByIds(ledger.map((l) => l.courseId)),
    ]);

    return {
      config: {
        defaultCommissionPercent: config.defaultCommissionPercent,
        minPayoutAmount: config.minPayoutAmount,
      },
      mySummary,
      platformSummary: actor.canManageAll
        ? {
            gross: platformAgg?._sum.grossAmount ?? 0,
            instructorShare: platformAgg?._sum.instructorAmount ?? 0,
            platformFee: platformAgg?._sum.platformFee ?? 0,
            paidOut: platformPaidAgg?._sum.amount ?? 0,
            pendingPayouts: platformPendingAgg?._sum.amount ?? 0,
          }
        : null,
      ledger: ledger.map((l) => {
        const u = users.get(l.instructorId);
        return {
          id: l.id,
          orderId: l.orderId,
          invoiceNumber: l.order.invoiceNumber ?? `#${l.orderId}`,
          instructorId: l.instructorId,
          instructorName: u?.name ?? `Instructor #${l.instructorId}`,
          instructorEmail: u?.email ?? '',
          courseId: l.courseId,
          courseTitle: courses.get(l.courseId)?.title ?? `Course #${l.courseId}`,
          grossAmount: l.grossAmount,
          commissionRate: l.commissionRate,
          instructorAmount: l.instructorAmount,
          platformFee: l.platformFee,
          status: l.status,
          createdAt: l.createdAt.toISOString(),
        };
      }),
      payouts: payouts.map((p) => {
        const u = users.get(p.instructorId);
        return {
          id: p.id,
          instructorId: p.instructorId,
          instructorName: u?.name ?? `Instructor #${p.instructorId}`,
          instructorEmail: u?.email ?? '',
          amount: p.amount,
          method: p.method,
          accountDetails: p.accountDetails,
          status: p.status,
          reference: p.reference,
          adminNotes: p.adminNotes,
          processedAt: p.processedAt?.toISOString() ?? null,
          createdAt: p.createdAt.toISOString(),
        };
      }),
    };
  }

  async requestPayout(
    actor: ActorContext,
    input: { amount: number; method?: string; accountDetails: string },
  ) {
    const config = await this.configService.getConfig();
    const amount = Math.trunc(Number(input.amount));
    const method = ['bank_transfer', 'upi', 'paypal'].includes(String(input.method))
      ? String(input.method)
      : 'bank_transfer';
    const accountDetails = String(input.accountDetails ?? '').trim().slice(0, 1000);
    if (!accountDetails) throw DomainException.invalidArgument('Provide bank or UPI payout account details.');
    if (!Number.isFinite(amount) || amount < config.minPayoutAmount) {
      throw DomainException.invalidArgument(
        `Minimum payout request is ₹${(config.minPayoutAmount / 100).toFixed(2)}.`,
      );
    }

    const payout = await this.prisma.$transaction(async (tx) => {
      // Serialize concurrent payout requests per instructor via Postgres transaction advisory lock
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${actor.userId})`;
      const summary = await this.summaryFor(actor.userId, tx);
      if (amount > summary.available) {
        throw DomainException.failedPrecondition('Requested amount exceeds your available balance.');
      }
      return tx.instructorPayout.create({
        data: {
          instructorId: actor.userId,
          amount,
          method,
          accountDetails,
          status: 'pending',
        },
      });
    });

    return { payout, message: 'Payout request submitted.' };
  }

  async processPayout(
    actor: ActorContext,
    payoutId: number,
    input: { status: string; reference?: string; adminNotes?: string },
  ) {
    const status = input.status === 'paid' ? 'paid' : input.status === 'rejected' ? 'rejected' : '';
    if (!status) throw DomainException.invalidArgument('Status must be "paid" or "rejected".');

    const existing = await this.prisma.instructorPayout.findUnique({ where: { id: payoutId } });
    if (!existing) throw DomainException.notFound('Payout request not found.');
    if (existing.status !== 'pending') {
      throw DomainException.failedPrecondition('Only pending payout requests can be processed.');
    }

    const updated = await this.prisma.instructorPayout.update({
      where: { id: payoutId },
      data: {
        status,
        reference: input.reference?.trim().slice(0, 180) || null,
        adminNotes: input.adminNotes?.trim().slice(0, 1000) || null,
        processedBy: actor.userId,
        processedAt: new Date(),
      },
    });

    await this.eventBus.publish(EVENT_ROUTING_KEYS.PAYOUT_PROCESSED, {
      payoutId: updated.id,
      instructorId: updated.instructorId,
      amount: updated.amount,
      status: updated.status,
    });

    return { payout: updated, message: `Payout #${updated.id} marked as ${status}.` };
  }
}
