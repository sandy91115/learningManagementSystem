import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext } from '@lokshala/contracts';
import type { Prisma } from '../../generated/prisma';
import { PrismaService } from '../prisma.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  async createForUser(
    userId: number,
    input: { type?: string; title: string; body: string; url?: string | null },
  ) {
    if (!Number.isInteger(userId) || userId <= 0) return null;
    const rawUrl = input.url?.trim() || null;
    const safeUrl =
      rawUrl && (rawUrl.startsWith('/') || rawUrl.startsWith('http://') || rawUrl.startsWith('https://'))
        ? rawUrl
        : null;
    return this.prisma.notification.create({
      data: {
        userId,
        type: (input.type || 'learning_update').slice(0, 80),
        data: {
          title: input.title.slice(0, 200),
          body: input.body.slice(0, 2000),
          url: safeUrl,
        } as Prisma.InputJsonValue,
      },
    });
  }

  async listMine(actor: ActorContext, unreadOnly = false, limit = 40) {
    const take = Math.max(1, Math.min(100, limit || 40));
    const [rows, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId: actor.userId, ...(unreadOnly ? { readAt: null } : {}) },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.notification.count({ where: { userId: actor.userId, readAt: null } }),
    ]);

    return {
      unreadCount,
      items: rows.map((r) => {
        const d = (r.data ?? {}) as { title?: string; body?: string; url?: string | null };
        return {
          id: r.id,
          type: r.type,
          title: d.title ?? 'Update',
          body: d.body ?? '',
          url: d.url ?? null,
          read: r.readAt !== null,
          readAt: r.readAt?.toISOString() ?? null,
          createdAt: r.createdAt.toISOString(),
        };
      }),
    };
  }

  async unreadCount(actor: ActorContext) {
    const unreadCount = await this.prisma.notification.count({
      where: { userId: actor.userId, readAt: null },
    });
    return { unreadCount };
  }

  async markRead(actor: ActorContext, id: string) {
    if (!UUID_RE.test(id)) throw DomainException.notFound('Notification not found.');
    const res = await this.prisma.notification.updateMany({
      where: { id, userId: actor.userId, readAt: null },
      data: { readAt: new Date() },
    });
    if (res.count === 0) {
      const exists = await this.prisma.notification.findFirst({ where: { id, userId: actor.userId } });
      if (!exists) throw DomainException.notFound('Notification not found.');
    }
    return { success: true, message: 'Notification marked as read.' };
  }

  async markAllRead(actor: ActorContext) {
    await this.prisma.notification.updateMany({
      where: { userId: actor.userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { success: true, message: 'All notifications marked as read.' };
  }

  async deleteOne(actor: ActorContext, id: string) {
    if (!UUID_RE.test(id)) throw DomainException.notFound('Notification not found.');
    await this.prisma.notification.deleteMany({ where: { id, userId: actor.userId } });
    return { success: true, message: 'Notification removed.' };
  }
}
