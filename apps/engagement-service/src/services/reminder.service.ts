import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RemoteClientsService } from '../infrastructure/remote-clients.service';
import { PrismaService } from '../prisma.service';
import { EmailTemplateService } from './email-template.service';
import { NotificationService } from './notification.service';
import { SettingsService } from './settings.service';

const ONE_HOUR_MS = 3_600_000;

@Injectable()
export class ReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReminderService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly remote: RemoteClientsService,
    private readonly templates: EmailTemplateService,
    private readonly notifications: NotificationService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit(): void {
    const enabled = this.config.get<string>('REMINDERS_CRON_ENABLED', 'true').toLowerCase() !== 'false';
    if (!enabled) return;
    this.timer = setInterval(() => {
      void this.runHourlyDispatch().catch((err) =>
        this.logger.warn(`Scheduled reminder sweep skipped: ${err instanceof Error ? err.message : String(err)}`),
      );
    }, ONE_HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async listLogs(limit = 50) {
    const rows = await this.prisma.reminderLog.findMany({
      orderBy: { sentAt: 'desc' },
      take: Math.max(1, Math.min(200, limit || 50)),
    });
    const users = await this.remote.getUsersByIds(rows.map((r) => r.userId));
    return {
      items: rows.map((r) => ({
        id: r.id,
        reminderType: r.reminderType,
        subjectId: r.subjectId,
        userId: r.userId,
        userName: users.get(r.userId)?.name ?? `User #${r.userId}`,
        userEmail: users.get(r.userId)?.email ?? '',
        sentAt: r.sentAt.toISOString(),
      })),
    };
  }

  async runHourlyDispatch() {
    const pending = await this.remote.getPendingReminders();
    const courseIds = [
      ...pending.liveSessions.map((s) => s.courseId),
      ...pending.assignments.map((a) => a.courseId),
      ...pending.expiringEnrollments.map((e) => e.courseId),
    ];
    const userIds = [
      ...pending.liveSessions.flatMap((s) => s.userIds),
      ...pending.assignments.flatMap((a) => a.userIds),
      ...pending.expiringEnrollments.map((e) => e.userId),
    ];
    const [courses, users] = await Promise.all([
      this.remote.getCoursesByIds(courseIds),
      this.remote.getUsersByIds(userIds),
    ]);

    let sent = 0;
    let skipped = 0;

    const deliverOnce = async (
      reminderType: string,
      subjectId: number,
      userId: number,
      templateKey: string,
      vars: Record<string, string>,
      url: string | null,
    ) => {
      const exists = await this.prisma.reminderLog.findUnique({
        where: { reminderType_subjectId_userId: { reminderType, subjectId, userId } },
      });
      if (exists) {
        skipped++;
        return;
      }
      const rendered = await this.templates.render(templateKey, vars);
      if (!rendered.enabled) {
        skipped++;
        return;
      }
      await this.prisma.reminderLog.create({
        data: { reminderType, subjectId, userId, sentAt: new Date() },
      });
      await this.notifications.createForUser(userId, {
        type: templateKey,
        title: rendered.subject,
        body: rendered.body,
        url,
      });
      const email = users.get(userId)?.email;
      if (email) {
        await this.settings.sendEmailIfEnabled(email, rendered.subject, rendered.body);
      }
      sent++;
    };

    for (const s of pending.liveSessions) {
      const course = courses.get(s.courseId);
      for (const uid of s.userIds) {
        await deliverOnce(
          'live_session_24h',
          s.id,
          uid,
          'live_session_reminder',
          {
            student_name: users.get(uid)?.name ?? 'Learner',
            course_title: course?.title ?? `Course #${s.courseId}`,
            session_title: s.title,
            starts_at: new Date(s.startsAt).toUTCString(),
            join_url: s.joinUrl,
          },
          s.joinUrl || (course ? `/learn/${course.slug}` : '/calendar'),
        );
      }
    }

    for (const a of pending.assignments) {
      const course = courses.get(a.courseId);
      for (const uid of a.userIds) {
        await deliverOnce(
          'assignment_due_24h',
          a.id,
          uid,
          'assignment_due_reminder',
          {
            student_name: users.get(uid)?.name ?? 'Learner',
            course_title: course?.title ?? `Course #${a.courseId}`,
            assignment_title: a.title,
            due_at: new Date(a.dueAt).toUTCString(),
          },
          course ? `/learn/${course.slug}` : '/calendar',
        );
      }
    }

    for (const e of pending.expiringEnrollments) {
      const course = courses.get(e.courseId);
      await deliverOnce(
        'course_expiry_3d',
        e.id,
        e.userId,
        'course_expiry_reminder',
        {
          student_name: users.get(e.userId)?.name ?? 'Learner',
          course_title: course?.title ?? `Course #${e.courseId}`,
          expires_at: new Date(e.expiresAt).toUTCString(),
        },
        course ? `/learn/${course.slug}` : '/my-learning',
      );
    }

    return {
      sent,
      skipped,
      checked: {
        liveSessions: pending.liveSessions.length,
        assignments: pending.assignments.length,
        expiringEnrollments: pending.expiringEnrollments.length,
      },
      message: `Reminder sweep complete: ${sent} dispatched, ${skipped} skipped (already logged or template disabled).`,
    };
  }
}
