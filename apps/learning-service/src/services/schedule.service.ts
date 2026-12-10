import { Inject, Injectable } from '@nestjs/common';
import { COMMON_TOKENS, DomainException, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type ActorContext, type CalendarEventDto } from '@lokshala/contracts';
import {
  buildIcsCalendar,
  normalizeOptionalHttpUrl,
  orderedPublishedLessons,
  parseOptionalDate,
  resolveMeetingJoinUrl,
} from '../domain/learning.helpers';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';

const VALID_PROVIDERS = new Set(['manual', 'zoom', 'google_meet', 'jitsi']);

@Injectable()
export class ScheduleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remote: RemoteClientsService,
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
  ) {}

  // ---- Live Sessions ----

  async listLiveSessions(courseId: number) {
    const items = await this.prisma.liveSession.findMany({
      where: { courseId },
      orderBy: { startsAt: 'asc' },
    });
    return { items };
  }

  async createLiveSession(
    actor: ActorContext,
    courseId: number,
    input: {
      provider?: string;
      title: string;
      description?: string;
      joinUrl?: string;
      hostUrl?: string;
      passcode?: string;
      replayUrl?: string;
      startsAt: string;
      durationMinutes?: number;
    },
  ) {
    const course = await this.remote.assertCanManageCourse(actor, courseId);
    const title = String(input.title ?? '').trim().slice(0, 180);
    if (!title) throw DomainException.invalidArgument('Live session title is required.');
    const provider = String(input.provider ?? 'manual').trim().toLowerCase();
    if (!VALID_PROVIDERS.has(provider)) {
      throw DomainException.invalidArgument('Provider must be manual, zoom, google_meet, or jitsi.');
    }
    const startsAt = parseOptionalDate(input.startsAt, 'startsAt');
    if (!startsAt) throw DomainException.invalidArgument('startsAt ISO timestamp is required.');

    const joinUrl = resolveMeetingJoinUrl(provider, input.joinUrl, course.slug);
    const created = await this.prisma.liveSession.create({
      data: {
        courseId,
        provider,
        title,
        description: input.description?.trim().slice(0, 5000) || null,
        joinUrl,
        hostUrl: normalizeOptionalHttpUrl(input.hostUrl, 'hostUrl'),
        passcode: input.passcode?.trim().slice(0, 60) || null,
        replayUrl: normalizeOptionalHttpUrl(input.replayUrl, 'replayUrl'),
        startsAt,
        durationMinutes: Math.max(15, Math.min(480, Math.trunc(Number(input.durationMinutes ?? 60)) || 60)),
      },
    });

    await this.eventBus.publish(EVENT_ROUTING_KEYS.LIVE_SESSION_SCHEDULED, {
      sessionId: created.id,
      courseId,
      title: created.title,
      startsAt: created.startsAt.toISOString(),
    });

    return { session: created };
  }

  async updateLiveSession(
    actor: ActorContext,
    courseId: number,
    sessionId: number,
    input: Partial<Parameters<ScheduleService['createLiveSession']>[2]>,
  ) {
    const course = await this.remote.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.liveSession.findFirst({ where: { id: sessionId, courseId } });
    if (!existing) throw DomainException.notFound('Live session not found.');

    const provider = input.provider ? input.provider.trim().toLowerCase() : existing.provider;
    if (!VALID_PROVIDERS.has(provider)) {
      throw DomainException.invalidArgument('Provider must be manual, zoom, google_meet, or jitsi.');
    }
    const updated = await this.prisma.liveSession.update({
      where: { id: sessionId },
      data: {
        provider,
        ...(input.title !== undefined ? { title: input.title.trim().slice(0, 180) } : {}),
        ...(input.description !== undefined ? { description: input.description?.trim().slice(0, 5000) || null } : {}),
        ...(input.joinUrl !== undefined ? { joinUrl: resolveMeetingJoinUrl(provider, input.joinUrl, course.slug) } : {}),
        ...(input.hostUrl !== undefined ? { hostUrl: normalizeOptionalHttpUrl(input.hostUrl, 'hostUrl') } : {}),
        ...(input.passcode !== undefined ? { passcode: input.passcode?.trim().slice(0, 60) || null } : {}),
        ...(input.replayUrl !== undefined ? { replayUrl: normalizeOptionalHttpUrl(input.replayUrl, 'replayUrl') } : {}),
        ...(input.startsAt ? { startsAt: parseOptionalDate(input.startsAt, 'startsAt')! } : {}),
        ...(input.durationMinutes !== undefined
          ? { durationMinutes: Math.max(15, Math.min(480, Math.trunc(input.durationMinutes))) }
          : {}),
      },
    });
    return { session: updated };
  }

  async deleteLiveSession(actor: ActorContext, courseId: number, sessionId: number) {
    await this.remote.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.liveSession.findFirst({ where: { id: sessionId, courseId } });
    if (!existing) throw DomainException.notFound('Live session not found.');
    await this.prisma.liveSession.delete({ where: { id: sessionId } });
    return { success: true, message: 'Live session deleted.' };
  }

  // ---- Announcements ----

  async listAnnouncements(courseId: number) {
    const items = await this.prisma.announcement.findMany({
      where: { courseId },
      orderBy: { id: 'desc' },
    });
    return { items };
  }

  async createAnnouncement(actor: ActorContext, courseId: number, input: { title: string; body: string }) {
    await this.remote.assertCanManageCourse(actor, courseId);
    const title = String(input.title ?? '').trim().slice(0, 180);
    const body = String(input.body ?? '').trim().slice(0, 10_000);
    if (!title || !body) throw DomainException.invalidArgument('Title and body are required.');
    const created = await this.prisma.announcement.create({ data: { courseId, title, body } });
    return { announcement: created };
  }

  async updateAnnouncement(
    actor: ActorContext,
    courseId: number,
    announcementId: number,
    input: { title: string; body: string },
  ) {
    await this.remote.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.announcement.findFirst({ where: { id: announcementId, courseId } });
    if (!existing) throw DomainException.notFound('Announcement not found.');
    const updated = await this.prisma.announcement.update({
      where: { id: announcementId },
      data: {
        title: input.title.trim().slice(0, 180),
        body: input.body.trim().slice(0, 10_000),
      },
    });
    return { announcement: updated };
  }

  async deleteAnnouncement(actor: ActorContext, courseId: number, announcementId: number) {
    await this.remote.assertCanManageCourse(actor, courseId);
    const existing = await this.prisma.announcement.findFirst({ where: { id: announcementId, courseId } });
    if (!existing) throw DomainException.notFound('Announcement not found.');
    await this.prisma.announcement.delete({ where: { id: announcementId } });
    return { success: true, message: 'Announcement deleted.' };
  }

  // ---- Calendar + .ics ----

  async getMyCalendar(actor: ActorContext, month?: string) {
    const enrollments = await this.prisma.enrollment.findMany({
      where: { userId: actor.userId, status: 'active' },
    });
    const courseIds = enrollments.map((e) => e.courseId);
    const [sessions, assignments] = courseIds.length
      ? await Promise.all([
          this.prisma.liveSession.findMany({ where: { courseId: { in: courseIds } } }),
          this.prisma.assignment.findMany({
            where: { courseId: { in: courseIds }, dueAt: { not: null } },
          }),
        ])
      : [[], []];

    const events: CalendarEventDto[] = [];
    for (const enrollment of enrollments) {
      const course = await this.remote.getCourseCurriculum(enrollment.courseId).catch(() => null);
      if (!course || course.status !== 'published') continue;

      for (const s of sessions.filter((x) => x.courseId === course.id)) {
        events.push({
          uid: `live-${s.id}`,
          type: 'live',
          label: 'Live session',
          title: s.title,
          courseId: course.id,
          courseTitle: course.title,
          courseSlug: course.slug,
          startsAt: s.startsAt.toISOString(),
          durationMinutes: s.durationMinutes,
          url: s.joinUrl,
          provider: s.provider,
        });
      }

      for (const a of assignments.filter((x) => x.courseId === course.id && x.dueAt)) {
        events.push({
          uid: `assignment-${a.id}`,
          type: 'assignment',
          label: 'Assignment due',
          title: a.title,
          courseId: course.id,
          courseTitle: course.title,
          courseSlug: course.slug,
          startsAt: a.dueAt!.toISOString(),
          durationMinutes: 30,
          url: `/learn/${course.slug}`,
        });
      }

      for (const lesson of orderedPublishedLessons(course)) {
        let unlockDate: Date | null = null;
        if (lesson.availableAt) {
          unlockDate = new Date(lesson.availableAt);
        } else if (lesson.dripDays > 0) {
          unlockDate = new Date(enrollment.createdAt.getTime() + lesson.dripDays * 86_400_000);
        }
        if (unlockDate && !Number.isNaN(unlockDate.getTime())) {
          events.push({
            uid: `drip-${enrollment.id}-${lesson.id}`,
            type: 'drip',
            label: 'Lesson unlocks',
            title: lesson.title,
            courseId: course.id,
            courseTitle: course.title,
            courseSlug: course.slug,
            startsAt: unlockDate.toISOString(),
            durationMinutes: lesson.durationMinutes,
            url: `/learn/${course.slug}/lessons/${lesson.id}`,
          });
        }
      }
    }

    events.sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
    const cleanMonth = month && /^\d{4}-\d{2}$/.test(month) ? month : '';
    const filtered = cleanMonth ? events.filter((e) => e.startsAt.startsWith(cleanMonth)) : events;

    return {
      month: cleanMonth || new Date().toISOString().slice(0, 7),
      events: filtered,
      ics: buildIcsCalendar(events),
    };
  }
}
