import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { Coupon, Prisma } from '../../generated/prisma';
import { parseOptionalDate } from '../domain/commerce.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';

@Injectable()
export class CouponService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
  ) {}

  async resolveValidCoupon(
    rawCode: string | null | undefined,
    eligibleCourseIds: number[],
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
    isBundle = false,
  ): Promise<Coupon | null> {
    const code = String(rawCode ?? '').trim().toUpperCase();
    if (!code) return null;

    const coupon = await tx.coupon.findFirst({
      where: { code, deletedAt: null },
    });
    if (!coupon || !coupon.active) {
      throw DomainException.invalidArgument('This coupon is invalid or inactive.');
    }
    if (coupon.expiresAt && coupon.expiresAt.getTime() <= Date.now()) {
      throw DomainException.invalidArgument('This coupon has expired.');
    }
    if (coupon.courseId !== null) {
      if (isBundle || !eligibleCourseIds.includes(coupon.courseId)) {
        throw DomainException.invalidArgument('This coupon does not apply to the selected item(s).');
      }
    }
    if (coupon.usageLimit !== null) {
      const used = await tx.order.count({
        where: { couponId: coupon.id, status: { in: ['pending', 'paid'] } },
      });
      if (used >= coupon.usageLimit) {
        throw DomainException.invalidArgument('This coupon has reached its usage limit.');
      }
    }
    return coupon;
  }

  async listAdmin(query: { status?: string; search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const search = query.search?.trim();

    const where: Prisma.CouponWhereInput = {
      deletedAt: null,
      ...(query.status === 'active' ? { active: true } : query.status === 'inactive' ? { active: false } : {}),
      ...(search ? { code: { contains: search.toUpperCase(), mode: 'insensitive' } } : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.coupon.findMany({
        where,
        include: {
          _count: { select: { orders: { where: { status: { in: ['pending', 'paid'] } } } } },
        },
        orderBy: { id: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.coupon.count({ where }),
    ]);

    const courses = await this.remote.getCoursesByIds(
      rows.map((r) => r.courseId).filter((id): id is number => id !== null),
    );

    return {
      total,
      page,
      limit,
      items: rows.map((r) => ({
        id: r.id,
        code: r.code,
        courseId: r.courseId,
        courseTitle: r.courseId ? (courses.get(r.courseId)?.title ?? `Course #${r.courseId}`) : null,
        type: r.type,
        value: r.value,
        usageLimit: r.usageLimit,
        usedCount: r._count.orders,
        expiresAt: r.expiresAt?.toISOString() ?? null,
        active: r.active,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async create(input: {
    code: string;
    courseId?: number | null;
    type: string;
    value: number;
    usageLimit?: number | null;
    expiresAt?: string | null;
    active?: boolean;
  }) {
    const code = String(input.code ?? '').trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9_-]{3,30}$/.test(code)) {
      throw DomainException.invalidArgument('Coupon code must be 3–30 alphanumeric, hyphen, or underscore characters.');
    }
    const type = input.type === 'fixed' ? 'fixed' : input.type === 'percent' ? 'percent' : '';
    if (!type) throw DomainException.invalidArgument('Coupon type must be "percent" or "fixed".');
    const value = Math.trunc(Number(input.value));
    if (!Number.isFinite(value) || value < 1 || (type === 'percent' && value > 100)) {
      throw DomainException.invalidArgument(
        type === 'percent' ? 'Percent discount must be between 1 and 100.' : 'Fixed discount must be at least 1 paise.',
      );
    }
    const courseId = input.courseId ? Number(input.courseId) : null;
    if (courseId !== null && (!Number.isInteger(courseId) || courseId <= 0)) {
      throw DomainException.invalidArgument('Invalid courseId.');
    }
    const usageLimit =
      input.usageLimit !== null && input.usageLimit !== undefined && String(input.usageLimit) !== ''
        ? Math.max(1, Math.trunc(Number(input.usageLimit)))
        : null;
    const expiresAt = parseOptionalDate(input.expiresAt, 'expiresAt');

    const created = await this.prisma.coupon.create({
      data: {
        code,
        courseId,
        type,
        value,
        usageLimit,
        expiresAt,
        active: input.active !== false,
      },
    });
    return { coupon: created, message: `Coupon ${created.code} created.` };
  }

  async update(
    id: number,
    input: Partial<{
      courseId: number | null;
      type: string;
      value: number;
      usageLimit: number | null;
      expiresAt: string | null;
      active: boolean;
    }>,
  ) {
    const existing = await this.prisma.coupon.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw DomainException.notFound('Coupon not found.');

    const type = input.type !== undefined ? (input.type === 'fixed' ? 'fixed' : 'percent') : existing.type;
    const value = input.value !== undefined ? Math.trunc(Number(input.value)) : existing.value;
    if (!Number.isFinite(value) || value < 1 || (type === 'percent' && value > 100)) {
      throw DomainException.invalidArgument('Invalid coupon discount value.');
    }

    const updated = await this.prisma.coupon.update({
      where: { id },
      data: {
        type,
        value,
        ...(input.courseId !== undefined ? { courseId: input.courseId ? Number(input.courseId) : null } : {}),
        ...(input.usageLimit !== undefined
          ? { usageLimit: input.usageLimit ? Math.max(1, Math.trunc(Number(input.usageLimit))) : null }
          : {}),
        ...(input.expiresAt !== undefined ? { expiresAt: parseOptionalDate(input.expiresAt, 'expiresAt') } : {}),
        ...(input.active !== undefined ? { active: Boolean(input.active) } : {}),
      },
    });
    return { coupon: updated, message: `Coupon ${updated.code} updated.` };
  }

  async remove(id: number) {
    const existing = await this.prisma.coupon.findFirst({ where: { id, deletedAt: null } });
    if (!existing) throw DomainException.notFound('Coupon not found.');
    await this.prisma.coupon.update({
      where: { id },
      data: { deletedAt: new Date(), active: false },
    });
    return { success: true, message: `Coupon ${existing.code} deleted.` };
  }
}
