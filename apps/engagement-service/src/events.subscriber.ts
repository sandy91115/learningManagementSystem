import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { COMMON_TOKENS, type ICachePort, type IEventBusPort } from '@lokshala/common';
import { EVENT_ROUTING_KEYS, type LmsEventMap } from '@lokshala/contracts';
import { RemoteClientsService } from './infrastructure/remote-clients.service';
import { EmailTemplateService } from './services/email-template.service';
import { NotificationService } from './services/notification.service';
import { SettingsService } from './services/settings.service';
import { WebhookService } from './services/webhook.service';

@Injectable()
export class DomainEventsSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DomainEventsSubscriber.name);

  constructor(
    @Inject(COMMON_TOKENS.EVENT_BUS_PORT) private readonly eventBus: IEventBusPort,
    @Inject(COMMON_TOKENS.CACHE_PORT) private readonly cache: ICachePort,
    private readonly remote: RemoteClientsService,
    private readonly notifications: NotificationService,
    private readonly templates: EmailTemplateService,
    private readonly settings: SettingsService,
    private readonly webhooks: WebhookService,
  ) {}

  async onModuleInit(): Promise<void> {
    const keys = [
      EVENT_ROUTING_KEYS.USER_REGISTERED,
      EVENT_ROUTING_KEYS.COURSE_PUBLISHED,
      EVENT_ROUTING_KEYS.ENROLLMENT_CREATED,
      EVENT_ROUTING_KEYS.COURSE_COMPLETED,
      EVENT_ROUTING_KEYS.SUBMISSION_GRADED,
      EVENT_ROUTING_KEYS.LIVE_SESSION_SCHEDULED,
      EVENT_ROUTING_KEYS.ORDER_PAID,
      EVENT_ROUTING_KEYS.ORDER_REFUNDED,
      EVENT_ROUTING_KEYS.SUBSCRIPTION_UPDATED,
      EVENT_ROUTING_KEYS.PAYOUT_PROCESSED,
    ];

    await this.eventBus.subscribe('engagement.events', keys, async (envelope) => {
      await this.handleNotification(envelope.event, envelope.payload as Record<string, unknown>);
      await this.webhooks.dispatch(envelope.event, envelope.payload as Record<string, unknown>);
    });
  }

  private async handleNotification(event: string, raw: Record<string, unknown>): Promise<void> {
    try {
      if (event === EVENT_ROUTING_KEYS.USER_REGISTERED) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.USER_REGISTERED];
        await this.notifications.createForUser(p.userId, {
          type: 'welcome',
          title: `Welcome to Lokshala, ${p.name}!`,
          body: 'Explore published courses, bundles, and memberships to begin learning.',
          url: '/catalog',
        });
      } else if (event === EVENT_ROUTING_KEYS.ENROLLMENT_CREATED) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.ENROLLMENT_CREATED];
        const [users, courses] = await Promise.all([
          this.remote.getUsersByIds([p.userId]),
          this.remote.getCoursesByIds([p.courseId]),
        ]);
        const user = users.get(p.userId);
        const course = courses.get(p.courseId);
        const rendered = await this.templates.render('enrollment_welcome', {
          student_name: user?.name ?? 'Learner',
          course_title: course?.title ?? `Course #${p.courseId}`,
        });
        if (rendered.enabled) {
          await this.notifications.createForUser(p.userId, {
            type: 'enrollment_welcome',
            title: rendered.subject,
            body: rendered.body,
            url: course ? `/learn/${course.slug}` : '/my-learning',
          });
          if (user?.email) await this.settings.sendEmailIfEnabled(user.email, rendered.subject, rendered.body);
        }
      } else if (event === EVENT_ROUTING_KEYS.COURSE_COMPLETED) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.COURSE_COMPLETED];
        const [users, courses] = await Promise.all([
          this.remote.getUsersByIds([p.userId]),
          this.remote.getCoursesByIds([p.courseId]),
        ]);
        const user = users.get(p.userId);
        const course = courses.get(p.courseId);
        const rendered = await this.templates.render('course_completed', {
          student_name: user?.name ?? 'Learner',
          course_title: course?.title ?? `Course #${p.courseId}`,
        });
        if (rendered.enabled) {
          await this.notifications.createForUser(p.userId, {
            type: 'course_completed',
            title: rendered.subject,
            body: rendered.body,
            url: p.certificateCode ? `/certificates/${p.certificateCode}` : '/my-learning',
          });
          if (user?.email) await this.settings.sendEmailIfEnabled(user.email, rendered.subject, rendered.body);
        }
      } else if (event === EVENT_ROUTING_KEYS.SUBMISSION_GRADED) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.SUBMISSION_GRADED];
        await this.notifications.createForUser(p.userId, {
          type: 'submission_graded',
          title: `Assignment graded (${p.grade}%)`,
          body: 'Your instructor reviewed your assignment submission and published your score.',
          url: '/gradebook',
        });
      } else if (event === EVENT_ROUTING_KEYS.ORDER_PAID) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.ORDER_PAID];
        await this.notifications.createForUser(p.userId, {
          type: 'order_paid',
          title: 'Payment confirmed',
          body: `Order #${p.orderId} (${p.currency} ${(p.amount / 100).toFixed(2)}) is paid and access is unlocked.`,
          url: `/orders/${p.orderId}`,
        });
      } else if (event === EVENT_ROUTING_KEYS.ORDER_REFUNDED) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.ORDER_REFUNDED];
        await this.notifications.createForUser(p.userId, {
          type: 'order_refunded',
          title: 'Order refunded',
          body: `Order #${p.orderId} has been refunded (INR ${(p.amount / 100).toFixed(2)}) and linked access has ended.`,
          url: `/orders/${p.orderId}`,
        });
      } else if (event === EVENT_ROUTING_KEYS.SUBSCRIPTION_UPDATED) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.SUBSCRIPTION_UPDATED];
        await this.notifications.createForUser(p.userId, {
          type: 'subscription_updated',
          title: `Membership status: ${p.status}`,
          body: 'Your Lokshala membership subscription status has been updated.',
          url: '/memberships',
        });
      } else if (event === EVENT_ROUTING_KEYS.PAYOUT_PROCESSED) {
        const p = raw as LmsEventMap[typeof EVENT_ROUTING_KEYS.PAYOUT_PROCESSED];
        await this.notifications.createForUser(p.instructorId, {
          type: 'payout_processed',
          title: `Payout ${p.status}`,
          body: `Your payout request #${p.payoutId} for INR ${(p.amount / 100).toFixed(2)} was marked ${p.status}.`,
          url: '/admin/earnings',
        });
      }
    } catch (err) {
      this.logger.warn(
        `Failed to emit notification for ${event}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.eventBus.close(), this.cache.close()]);
  }
}
