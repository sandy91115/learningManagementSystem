import { Injectable } from '@nestjs/common';
import { DomainException } from '@lokshala/common';
import type { ActorContext } from '@lokshala/contracts';
import { canManageCourse } from '../domain/learning.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';

@Injectable()
export class CommunityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
  ) {}

  async getMyWishlist(actor: ActorContext) {
    const rows = await this.prisma.wishlist.findMany({ where: { userId: actor.userId } });
    const courses = await this.remote.getCoursesByIds(rows.map((r) => r.courseId));
    return {
      items: rows
        .map((r) => courses.get(r.courseId))
        .filter((c) => Boolean(c && c.status === 'published')),
    };
  }

  async toggleWishlist(actor: ActorContext, courseId: number) {
    const key = { userId_courseId: { userId: actor.userId, courseId } };
    const existing = await this.prisma.wishlist.findUnique({ where: key });
    if (existing) {
      await this.prisma.wishlist.delete({ where: key });
      return { wishlisted: false, message: 'Removed from wishlist.' };
    }
    await this.prisma.wishlist.create({ data: { userId: actor.userId, courseId } });
    return { wishlisted: true, message: 'Saved to wishlist.' };
  }

  async getCourseCommunity(viewerUserId: number, courseId: number, lessonId: number) {
    const [wish, reviews, discussions] = await Promise.all([
      viewerUserId > 0
        ? this.prisma.wishlist.findUnique({ where: { userId_courseId: { userId: viewerUserId, courseId } } })
        : null,
      this.prisma.review.findMany({ where: { courseId }, orderBy: { id: 'desc' }, take: 50 }),
      this.prisma.discussion.findMany({
        where: { courseId, parentId: null, ...(lessonId > 0 ? { lessonId } : {}) },
        include: { replies: { orderBy: { createdAt: 'asc' } } },
        orderBy: { createdAt: 'desc' },
        take: 60,
      }),
    ]);

    const userIds = new Set<number>();
    for (const r of reviews) userIds.add(r.userId);
    for (const d of discussions) {
      userIds.add(d.userId);
      for (const rep of d.replies) userIds.add(rep.userId);
    }
    const users = await this.remote.getUsersByIds([...userIds]);
    const avgRating =
      reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
        : 0;

    return {
      wishlisted: Boolean(wish),
      averageRating: avgRating,
      reviewCount: reviews.length,
      reviews: reviews.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: users.get(r.userId)?.name ?? `Learner #${r.userId}`,
        rating: r.rating,
        body: r.body,
        createdAt: r.createdAt.toISOString(),
      })),
      discussions: discussions.map((d) => ({
        id: d.id,
        courseId: d.courseId,
        lessonId: d.lessonId,
        userId: d.userId,
        userName: users.get(d.userId)?.name ?? `User #${d.userId}`,
        userRole: users.get(d.userId)?.role ?? 'student',
        body: d.body,
        resolved: d.resolved,
        createdAt: d.createdAt.toISOString(),
        replies: d.replies.map((rep) => ({
          id: rep.id,
          userId: rep.userId,
          userName: users.get(rep.userId)?.name ?? `User #${rep.userId}`,
          userRole: users.get(rep.userId)?.role ?? 'student',
          body: rep.body,
          createdAt: rep.createdAt.toISOString(),
        })),
      })),
    };
  }

  async upsertReview(actor: ActorContext, courseId: number, input: { rating: number; body: string }) {
    const enrolled = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: actor.userId, courseId } },
    });
    if (!enrolled || enrolled.status !== 'active') {
      throw DomainException.permissionDenied('Enroll in this course before writing a review.');
    }
    const rating = Math.trunc(Number(input.rating));
    const body = String(input.body ?? '').trim().slice(0, 3000);
    if (rating < 1 || rating > 5 || body.length < 3) {
      throw DomainException.invalidArgument('Provide a rating (1–5) and a short review comment.');
    }

    const review = await this.prisma.review.upsert({
      where: { userId_courseId: { userId: actor.userId, courseId } },
      create: { userId: actor.userId, courseId, rating, body },
      update: { rating, body },
    });
    return { review, message: 'Review saved.' };
  }

  async deleteReview(actor: ActorContext, courseId: number, reviewId: number) {
    const existing = await this.prisma.review.findFirst({ where: { id: reviewId, courseId } });
    if (!existing) throw DomainException.notFound('Review not found.');
    if (existing.userId !== actor.userId) {
      await this.remote.assertCanManageCourse(actor, courseId);
    }
    await this.prisma.review.delete({ where: { id: reviewId } });
    return { success: true, message: 'Review deleted.' };
  }

  async createDiscussion(
    actor: ActorContext,
    courseId: number,
    input: { body: string; lessonId?: number | null; parentId?: number | null },
  ) {
    const course = await this.remote.getCourseCurriculum(courseId);
    if (!course.allowComments) {
      throw DomainException.failedPrecondition('Discussions are disabled for this course.');
    }
    const manager = canManageCourse(actor, course);
    if (!manager) {
      const enrolled = await this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: actor.userId, courseId } },
      });
      if (!enrolled || enrolled.status !== 'active') {
        throw DomainException.permissionDenied('Enroll in this course to join discussions.');
      }
    }

    const body = String(input.body ?? '').trim().slice(0, 5000);
    if (body.length < 2) throw DomainException.invalidArgument('Discussion message cannot be empty.');

    let parentId: number | null = null;
    let lessonId = input.lessonId ? Number(input.lessonId) : null;
    if (input.parentId) {
      const parent = await this.prisma.discussion.findFirst({
        where: { id: Number(input.parentId), courseId, parentId: null },
      });
      if (!parent) throw DomainException.notFound('Parent discussion thread not found.');
      parentId = parent.id;
      lessonId = parent.lessonId;
    }

    const created = await this.prisma.discussion.create({
      data: { courseId, lessonId, userId: actor.userId, parentId, body },
    });
    return { discussion: created };
  }

  async updateDiscussion(
    actor: ActorContext,
    courseId: number,
    discussionId: number,
    input: { body?: string; resolved?: boolean },
  ) {
    const existing = await this.prisma.discussion.findFirst({ where: { id: discussionId, courseId } });
    if (!existing) throw DomainException.notFound('Discussion not found.');
    const isOwner = existing.userId === actor.userId;
    if (!isOwner) {
      await this.remote.assertCanManageCourse(actor, courseId);
    }

    const updated = await this.prisma.discussion.update({
      where: { id: discussionId },
      data: {
        ...(input.body !== undefined ? { body: input.body.trim().slice(0, 5000) } : {}),
        ...(input.resolved !== undefined ? { resolved: Boolean(input.resolved) } : {}),
      },
    });
    return { discussion: updated };
  }

  async deleteDiscussion(actor: ActorContext, courseId: number, discussionId: number) {
    const existing = await this.prisma.discussion.findFirst({ where: { id: discussionId, courseId } });
    if (!existing) throw DomainException.notFound('Discussion not found.');
    if (existing.userId !== actor.userId) {
      await this.remote.assertCanManageCourse(actor, courseId);
    }
    await this.prisma.discussion.delete({ where: { id: discussionId } });
    return { success: true, message: 'Discussion deleted.' };
  }
}
